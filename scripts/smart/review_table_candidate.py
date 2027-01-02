"""Local manual correction evidence, bound to the exact candidate JSON bytes; no order output."""
import argparse
import hashlib
import json
import os
import stat
import sys
import unicodedata

MAX_DOC = 512 * 1024


def text(value, cap):
    if (not isinstance(value, str) or not value.strip() or len(value.encode()) > cap
        or any(unicodedata.category(c) in ("Cc", "Cf", "Cs") for c in value)):
        raise ValueError("invalid text")
    return value


def propose(raw, patch):
    candidate = json.loads(raw)
    edits = json.loads(patch)
    if (not isinstance(candidate, dict) or candidate.get("source") != "IMAGE_LOCAL_CANDIDATE"
        or candidate.get("dispatchable") is not False or candidate.get("persisted") is not False
        or candidate.get("requiresHumanReview") is not True
        or not isinstance(candidate.get("visualTableLayout"), dict)):
        raise ValueError("not a visual candidate")
    observations = candidate["observations"]
    if not isinstance(observations, list) or len(observations) > 500:
        raise ValueError("invalid observations")
    digest = hashlib.sha256(raw).hexdigest()
    if (not isinstance(edits, dict) or set(edits) != {"candidateSha256", "corrections"}
        or edits["candidateSha256"] != digest or not isinstance(edits["corrections"], list)
        or len(edits["corrections"]) > len(observations)):
        raise ValueError("candidate changed")
    proposed = []
    seen = set()
    for edit in edits["corrections"]:
        if not isinstance(edit, dict) or set(edit) != {"observationIndex", "original", "value", "reason"}:
            raise ValueError("invalid correction")
        index = edit["observationIndex"]
        if type(index) is not int or not 0 <= index < len(observations) or index in seen:
            raise ValueError("unknown or duplicate observation")
        original = text(observations[index]["text"], 2048)
        if edit["original"] != original:
            raise ValueError("original changed")
        value = text(edit["value"], 2048)
        reason = text(edit["reason"], 512)
        seen.add(index)
        proposed.append({
            "observationIndex": index, "original": original,
            "proposedManualValue": value, "reason": reason,
            "requiresHumanReview": True,
        })
    return {
        "source": "LOCAL_MANUAL_IMAGE_REVIEW_PROPOSAL", "candidateSha256": digest,
        "originalCandidate": candidate, "manualCorrections": proposed,
        "requiresHumanReview": True, "dispatchable": False, "persisted": False,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corrections", required=True)
    args = parser.parse_args()
    raw = sys.stdin.buffer.read(MAX_DOC + 1)
    with os.fdopen(os.open(args.corrections, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as f:
        if not stat.S_ISREG(os.fstat(f.fileno()).st_mode):
            raise ValueError("invalid input")
        patch = f.read(MAX_DOC + 1)
    if max(len(raw), len(patch)) > MAX_DOC:
        raise ValueError("input too large")
    print(json.dumps(propose(raw, patch), ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, OSError, UnicodeError, RecursionError):
        print('{"error":"INVALID_LOCAL_REVIEW_PROPOSAL","dispatchable":false,"persisted":false}')
        sys.exit(2)
