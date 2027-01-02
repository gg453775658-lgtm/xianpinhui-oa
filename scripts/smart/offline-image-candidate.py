#!/usr/bin/env python3
"""Private Linux CLI. Source image on stdin; candidate JSON on stdout; no network or persistence."""
import argparse
import csv
import hashlib
import io
import json
import os
import resource
import stat
import subprocess
import sys
import unicodedata
import warnings

MAX_FILE = 4 * 1024 * 1024
MAX_PIXELS = 2_000_000
MAX_ROWS = 500
MAX_TEXT = 32 * 1024
ENGINE = "/usr/bin/tesseract"
MODEL_DIR = "/usr/share/tesseract-ocr/5/tessdata"


class Invalid(Exception):
    pass


def decode_image(raw):
    try:
        from PIL import Image, ImageOps
    except ImportError:
        raise Invalid("LOCAL_IMAGE_DECODER_MISSING")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG")) as src:
                w, h = src.size
                if min(w, h) < 1 or w * h > MAX_PIXELS or max(w, h) > 4096:
                    raise Invalid("IMAGE_DIMENSIONS_EXCEEDED")
                if getattr(src, "n_frames", 1) != 1:
                    raise Invalid("MULTIFRAME_UNSUPPORTED")
                fixed = ImageOps.exif_transpose(src).convert("RGBA")
                white = Image.new("RGB", fixed.size, "white")
                white.paste(fixed, mask=fixed.getchannel("A"))
                return white
    except Invalid:
        raise
    except Exception:
        raise Invalid("INVALID_OR_UNSUPPORTED_IMAGE")


def checked_row(text, box, width, height, score=None):
    if not isinstance(text, str) or not text.strip() or any(
        unicodedata.category(ch) in ("Cc", "Cf", "Cs") for ch in text
    ) or len(text.encode()) > 2048:
        raise Invalid("INVALID_ROW_TEXT")
    if not isinstance(box, list) or len(box) != 4 or any(type(v) is not int for v in box):
        raise Invalid("INVALID_ROW_REGION")
    x, y, w, h = box
    if min(x, y) < 0 or min(w, h) < 1 or x+w > width or y+h > height:
        raise Invalid("INVALID_ROW_REGION")
    return {"text": text, "regionXYWH": box, "engineScoreHint": score, "requiresReview": True}


def read_manual(path, width, height, digest):
    # Only explicitly supplied, regular local files. No URLs/FIFOs/symlinks.
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            raise Invalid("INVALID_MANUAL_INPUT")
        payload = f.read(MAX_TEXT * 3 + 1)
    if len(payload) > MAX_TEXT * 3:
        raise Invalid("MANUAL_INPUT_TOO_LARGE")
    data = json.loads(payload)
    if not isinstance(data, dict) or set(data) != {"imageSha256", "lines"} or data["imageSha256"] != digest:
        raise Invalid("MANUAL_SOURCE_MISMATCH")
    rows = data["lines"]
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_ROWS:
        raise Invalid("INVALID_MANUAL_ROWS")
    result = []
    for r in rows:
        if not isinstance(r, dict) or set(r) != {"text", "regionXYWH"}:
            raise Invalid("INVALID_MANUAL_ROW")
        result.append(checked_row(r["text"], r["regionXYWH"], width, height))
    return result


def worker_limits():
    resource.setrlimit(resource.RLIMIT_CPU, (10, 10))
    resource.setrlimit(resource.RLIMIT_AS, (768 << 20, 768 << 20))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def english_tokens(image):
    if not os.access(ENGINE, os.X_OK) or not os.path.isfile(os.path.join(MODEL_DIR, "eng.traineddata")):
        return "LOCAL_ENGLISH_MODEL_UNAVAILABLE", []
    pixels = io.BytesIO()
    image.save(pixels, format="PPM")  # re-encode decoded pixels; never forward original metadata
    try:
        run = subprocess.run([ENGINE, "stdin", "stdout", "--tessdata-dir", MODEL_DIR,
                              "-l", "eng", "--psm", "6", "tsv"],
                             input=pixels.getvalue(), stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, timeout=15, check=False,
                             env={"LANG":"C", "OMP_THREAD_LIMIT":"1"}, preexec_fn=worker_limits)
    except (OSError, subprocess.TimeoutExpired):
        return "LOCAL_ENGINE_UNAVAILABLE_OR_TIMEOUT", []
    if run.returncode or len(run.stdout) > 2_000_000:
        return "LOCAL_ENGINE_FAILED", []
    words = []
    total = 0
    for w in csv.DictReader(io.StringIO(run.stdout.decode("utf8")), delimiter="\t", quoting=csv.QUOTE_NONE):
        if w["level"] != "5" or not w["text"].strip():
            continue
        total += len(w["text"].encode())
        if len(words) >= MAX_ROWS or total > MAX_TEXT:
            return "TOO_MANY_TOKENS_REQUIRES_MANUAL", []
        score = float(w["conf"])
        row = checked_row(w["text"], [int(w[k]) for k in ("left","top","width","height")],
                          *image.size, round(score, 2) if 0 <= score <= 100 else None)
        row["layoutLine"] = [int(w[k]) for k in ("block_num","par_num","line_num")]
        words.append(row)
    return ("ENGLISH_TOKENS_REQUIRE_REVIEW" if words else "NO_TEXT_REQUIRES_MANUAL"), words


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--printed-english", action="store_true", help="explicit opt-in for English printed text only")
    group.add_argument("--manual-json", help="local transcription JSON bound to exact image hash")
    args = parser.parse_args()
    raw = sys.stdin.buffer.read(MAX_FILE + 1)
    if not 1 <= len(raw) <= MAX_FILE:
        raise Invalid("EMPTY_OR_TOO_LARGE")
    image = decode_image(raw)
    digest = hashlib.sha256(raw).hexdigest()
    provider, status, rows = "NONE", "NO_CHINESE_OR_HANDWRITING_PROVIDER_USE_MANUAL", []
    if args.manual_json:
        rows = read_manual(args.manual_json, *image.size, digest)
        if sum(len(r["text"].encode()) for r in rows) > MAX_TEXT:
            raise Invalid("MANUAL_TEXT_TOO_LARGE")
        provider, status = "HUMAN_TRANSCRIPTION", "MANUAL_LINES_REQUIRE_REVIEW"
    elif args.printed_english:
        provider = "LOCAL_TESSERACT_ENG"
        status, rows = english_tokens(image)
    return {"version":"sb2-offline-preview-v1","source":"IMAGE_LOCAL_CANDIDATE",
            "imageSha256":digest, "orientedSize":list(image.size), "provider":provider,
            "status":status,"observations":rows, "requiresHumanReview":True,
            "dispatchable":False, "persisted":False}


if __name__ == "__main__":
    try:
        print(json.dumps(main(), ensure_ascii=False, allow_nan=False))
    except (Invalid, UnicodeError, ValueError, TypeError, OSError, KeyError, RecursionError) as e:
        code = str(e) if isinstance(e, Invalid) else "INVALID_LOCAL_INPUT"
        print(json.dumps({"error":code,"dispatchable":False,"persisted":False}))
        sys.exit(2)
