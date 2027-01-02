"""Independent final QA for one original quality-flow entry, not OA CI Gate.

No business/test modifications. No OCR, device, production, or other UI verdict.
Runs only on the first authorized creation of the dedicated branch.
"""
import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

BUSINESS_SHA = "e6d5f143b46c3a64035e064384771f22a5de6380"
BUSINESS_TREE = "ec601396b0ba8e1a0dec1ebece73491b3ca9b2a7"
BRANCH = "qa/oa-quality-e6d5f14"
CONTROLLER_PATHS = [".github/workflows/oa-quality-qa-e6d5f14.yml","qa/quality-e6d5f14/run.py"]
FROZEN_BLOBS = {
  ".node-version": "2d13ceba3e92f0d4432fd5d9516f1702dc65a57e",
  "package.json": "92b531138c503a42c711d6d98def3eab67d9dae2",
  "pnpm-lock.yaml": "f814657652847ac7fc7b7f5f2da8db32184391bf",
  "tsconfig.build.json": "dfbd53824cb2ea36513e0ac8db95e5885707e2bf",
  "tests/ui/browser-fixture.mjs": "e4a9d5e32a3f919503a78c4c9fa9c54029fd7613",
  "tests/ui/browser-flow.py": "88e0eace8ccf2dc59691d6be7fe4bbfb0d7eb34b",
  "tests/ui/browser-smoke.py": "5f460a1ad79ee623a9f1e2eceaa1ff033303b005",
  "tests/ui/flow-seed.mjs": "314a7f3f12e6943e7f9e35f2060e422ed7fca252",
  "tests/ui/mini-sign-flow.mjs": "10d00b724d55782ec6e8efe25a923a3354c81fff",
  ".github/workflows/verify.yml": "307f0adc23d25387682d2353744322a9cff56dd7"
}
ORIGINAL = ["node", "tests/ui/browser-fixture.mjs", "--quality-flow"]
EXPECTED_PNG = {
    "01-login.png", "02-workspace.png", "03-purchase.png",
    "04-independent-approval.png", "05-manual-sale.png",
    "06-actual-inbound.png", "07-request-hold.png", "08-confirm-hold.png",
    "09-dispatch.png", "10-record-signature.png", "11-check-signature.png",
    "12-signature-ar.png", "13-actual-partial-arrival.png",
    "14-admin-real-inbox.png",
}
MARKERS = {
    "ui_quality": "PASS approved UI original PO and arrival",
    "same_sqlite": "PASS actual SQLite reconciliation: 5.000 in, 3.000 out, 2.000 signed",
    "native_vm": "PASS native Page/real SQLite:",
    "entry_complete": "Real Fastify / SQLite / browser loopback smoke passed.",
}


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def verify_source(root):
    require(git(root, "rev-parse", "HEAD") == BUSINESS_SHA, "Wrong source commit")
    require(git(root, "rev-parse", "HEAD^{tree}") == BUSINESS_TREE, "Wrong source tree")
    require(not git(root, "status", "--porcelain", "--untracked-files=no"), "Tracked source changed")
    for path, digest in FROZEN_BLOBS.items():
        require(git(root, "rev-parse", "HEAD:" + path) == digest, "Wrong blob: " + path)
        require(git(root, "hash-object", path) == digest, "Changed source bytes: " + path)


def verify_controller(root):
    require(os.environ.get("GITHUB_ACTIONS") == "true", "Only authorized Actions runner")
    require(os.environ.get("GITHUB_REF") == "refs/heads/" + BRANCH, "Wrong QA branch")
    require(os.environ.get("GITHUB_EVENT_NAME") == "push", "Only creation push")
    require(os.environ.get("GITHUB_RUN_ATTEMPT") == "1", "No reruns")
    sha = git(root, "rev-parse", "HEAD")
    require(sha == os.environ.get("GITHUB_SHA"), "Wrong controller checkout")
    require(git(root, "rev-list", "--parents", "-n", "1", sha).split() == [sha, BUSINESS_SHA],
            "Controller is not a single child of frozen source")
    rows = git(root, "diff", "--name-status", "--no-renames", BUSINESS_SHA, sha).splitlines()
    require(sorted(rows) == ["A\t" + name for name in CONTROLLER_PATHS], "Unexpected controller changes")
    require(not git(root, "status", "--porcelain", "--untracked-files=no"), "Tracked controller changed")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    require(event.get("created") is True and event.get("ref") == "refs/heads/" + BRANCH
            and event.get("after") == sha, "Not authorized first creation")
    return {
        "controller_sha": sha,
        "controller_tree": git(root, "rev-parse", "HEAD^{tree}"),
        "run_id": os.environ["GITHUB_RUN_ID"],
        "attempt": 1,
    }


def identity(a):
    source = a.business.resolve()
    verify_source(source)
    return {
        **verify_controller(a.controller.resolve()),
        "business_sha": BUSINESS_SHA,
        "business_tree": BUSINESS_TREE,
        "scope": "independent-final-quality-flow-only-not-official-ci-gate",
        "command": ORIGINAL,
        "ocr": "not exercised by this original entry; no OCR verdict",
    }


def write_result(where, result):
    where.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("QUALITY FLOW EXECUTION METADATA " + json.dumps(result, ensure_ascii=False), flush=True)


def preflight(a):
    result = {**identity(a), "preflight_passed": True, "execution_started": False, "success": False}
    a.evidence.mkdir(parents=True, exist_ok=False)
    write_result(a.evidence / "summary.json", result)
    return 0


def capture(root, evidence_dir, screenshots_dir):
    env = {**os.environ, "XPH_UI_FIXTURE": "ISOLATED_TEST_ONLY",
           "XPH_UI_SCREEN_DIR": str(screenshots_dir)}
    started = time.monotonic()
    sha256 = hashlib.sha256()
    markers = {key: 0 for key in MARKERS}
    # Keep the original test's actual output on the job log, not in shareable artifacts.
    with (evidence_dir / "private-output.log").open("xb") as raw:
        p = subprocess.Popen(ORIGINAL, cwd=root, env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        with p.stdout as data:
            for line in iter(data.readline, b""):
                sha256.update(line)
                raw.write(line)
                sys.stdout.buffer.write(line)
                sys.stdout.buffer.flush()
                content = line.decode("utf-8", errors="replace")
                for key, marker in MARKERS.items():
                    markers[key] += content.count(marker)
        exit_code = p.wait()
    return {"exit": exit_code, "elapsed_seconds": round(time.monotonic() - started, 3),
            "log_sha256": sha256.hexdigest(), "observed_completion_markers": markers}


def capture_pngs(raw_dir, public_dir):
    # Only actual PNG files emitted by the frozen original entry; no DB or fixture data.
    public_dir.mkdir(exist_ok=False)
    found = set()
    artifacts = []
    total = 0
    for name in sorted(EXPECTED_PNG):
        f = raw_dir / name
        if not f.exists():
            continue
        require(f.is_file() and not f.is_symlink() and f.resolve().parent == raw_dir.resolve(),
                "Invalid PNG source")
        size = f.stat().st_size
        require(24 <= size <= 16 * 1024 * 1024 and total + size <= 128 * 1024 * 1024,
                "PNG evidence size exceeded")
        data = f.read_bytes()
        require(data.startswith(b"\x89PNG\r\n\x1a\n"), "Invalid PNG evidence")
        total += size
        shutil.copyfile(f, public_dir / name)
        found.add(name)
        artifacts.append({"name": name, "bytes": size, "sha256": hashlib.sha256(data).hexdigest()})
    return artifacts, sorted(EXPECTED_PNG - found)


def run(a):
    a.evidence = a.evidence.resolve()
    expected = identity(a)
    result_path = a.evidence / "summary.json"
    previous = json.loads(result_path.read_text(encoding="utf-8"))
    require(previous == {**expected, "preflight_passed": True, "execution_started": False,
                         "success": False}, "Preflight evidence missing or execution already started")
    result = {**previous}
    try:
        require(importlib.metadata.version("playwright") == "1.62.0", "Wrong official Playwright")
        require(os.environ.get("OA_FINAL_REQUIRE_PADDLE") == "1", "Strict OCR flag changed")
        raw = a.evidence / "ui-private"
        raw.mkdir(exist_ok=False)
        result["execution_started"] = True
        write_result(result_path, result)
        result["execution"] = capture(a.business.resolve(), a.evidence, raw)
        result["pngs"], result["missing_pngs"] = capture_pngs(raw, a.evidence / "screenshots")
        result["png_count"] = len(result["pngs"])
        require(identity(a) == expected, "Source/controller identity changed")
        require(result["execution"]["exit"] == 0, "Original UI process did not pass")
        require(all(v == 1 for v in result["execution"]["observed_completion_markers"].values()),
                "Expected original completion markers absent or repeated")
        require(not result["missing_pngs"], "Expected actual PNGs missing")
        result["success"] = True
    except Exception as exc:
        result["failure"] = str(exc)[:300]
    finally:
        write_result(result_path, result)
    return 0 if result["success"] else 1


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=["preflight", "run"])
    for name in ("controller", "business", "evidence"):
        p.add_argument("--" + name, type=Path, required=True)
    a = p.parse_args()
    sys.exit(preflight(a) if a.mode == "preflight" else run(a))
