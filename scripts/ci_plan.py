"""Exact Git checkout planning and stable aggregate for the OA verification workflow."""
from dataclasses import asdict
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import time
from urllib.error import URLError

from ci_proof import (GitHub, JOBS, MODES, PROOF_MODES, REPO, WORKFLOW, Snapshot, Unverified,
                      actual_git_object, canonical, current_pr, expected_jobs, integer,
                      job_mode, merged_head, oid, prove_run, receipt, require, workflow_id)

POLICY = (WORKFLOW, "scripts/ci_plan.py", "scripts/ci_proof.py", "scripts/test_ci_plan.py")
# An ordinary post-merge shortcut needs an explicit architecture-approved
# non-sensitive path; no current business source qualifies by default.
ORDINARY = frozenset()
ERRORS = (ValueError, KeyError, TypeError, IndexError, AttributeError, OSError, subprocess.SubprocessError, URLError)


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def commit(sha):
    sha = oid(sha)
    parts = git("show", "-s", "--format=%H %T %P", sha).decode("ascii").split()
    require(len(parts) >= 2 and parts[0] == sha)
    return oid(parts[1]), tuple(map(oid, parts[2:]))


def policy_at(sha):
    blobs = [oid(git("rev-parse", "--verify", oid(sha) + ":" + p).decode("ascii").strip()) for p in POLICY]
    return hashlib.sha256(canonical(blobs).encode()).hexdigest()


def clean():
    require(not git("status", "--porcelain=v1", "--untracked-files=no"))


def text_blob(blob):
    require(oid(blob) != "0" * 40)
    data = git("cat-file", "blob", blob)
    require(len(data) <= 2 * 1024 * 1024)
    value = data.decode("utf-8")
    require(not any(ord(c) < 32 and c not in "\t\n\r" for c in value))


def classify(base, target):
    """Conservative actual whole-tree diff; never GitHub truncated file lists."""
    try:
        base, target = oid(base), oid(target)
        if policy_at(base) != policy_at(target):
            return "FULL"
        raw = git("diff-tree", "-r", "--no-commit-id", "--raw", "--no-abbrev", "-z",
                  "--no-renames", base, target)
        parts = raw.split(b"\0")
        require(parts[-1] == b"" and len(parts) >= 3 and len(parts) % 2 == 1)
        kinds = set()
        for i in range(0, len(parts) - 1, 2):
            header, path = parts[i].decode("ascii"), parts[i + 1].decode("utf-8")
            old_mode, new_mode, old_blob, new_blob, status = header.removeprefix(":").split(" ")
            require(header.startswith(":") and status in {"A", "M", "D"} and "\x00" not in path
                    and str(PurePosixPath(path)) == path and not path.startswith("/")
                    and all(c.isprintable() for c in path))
            require((old_mode, new_mode) == {"A": ("000000", "100644"), "M": ("100644", "100644"),
                                           "D": ("100644", "000000")}[status])
            if path.startswith("docs/") and path.endswith(".md"):
                kinds.add("DOCS_ONLY")
            elif path in ORDINARY:
                kinds.add("ORDINARY")
                # A future exact approved ordinary leaf must remain a regular
                # file; creating/deleting it is a different architectural change.
                require(status == "M")
            else:
                return "FULL"
            for mode, blob in ((old_mode, old_blob), (new_mode, new_blob)):
                if mode == "100644":
                    text_blob(blob)
                else:
                    require(blob == "0" * 40)
        return "ORDINARY" if "ORDINARY" in kinds else "DOCS_ONLY"
    except ERRORS:
        return "FULL"


def actual_event(env, body):
    require(env["GITHUB_REPOSITORY"] == REPO and body["repository"]["full_name"] == REPO)
    event = env["GITHUB_EVENT_NAME"]
    checkout = oid(env["GITHUB_SHA"])
    require(git("rev-parse", "HEAD").decode("ascii").strip() == checkout)
    clean()
    tree, parents = commit(checkout)
    if event == "pull_request":
        pr = body["pull_request"]
        number = integer(body["number"])
        base, head = oid(pr["base"]["sha"]), oid(pr["head"]["sha"])
        require(body["action"] in {"opened", "synchronize", "reopened", "ready_for_review"}
                and pr["number"] == number and pr["base"]["ref"] == "main"
                and pr["base"]["repo"]["full_name"] == REPO and pr["state"] == "open"
                and env["GITHUB_REF"] == f"refs/pull/{number}/merge" and parents == (base, head))
    else:
        require(event == "push" and body["ref"] == env["GITHUB_REF"] == "refs/heads/main"
                and body["after"] == checkout and body["deleted"] is False)
        base, head, number = oid(body["before"]), checkout, 0
    return Snapshot(event, number, base, head, checkout, tree, parents, policy_at(checkout))


def exact_main_base(projection, sha, policy):
    tree, parents = commit(sha)
    before = oid(projection["base"])
    # The baseline is itself an actually completed main FULL_POST, not a
    # synthetic retry or PR. Its actual checkout must be this exact Git object.
    return Snapshot("push", 0, before, sha, sha, tree, parents, policy)


def prior_full_baseline(api, wf, base, policy):
    """Every traversed main must itself have completed its applicable gate."""
    chain = []
    for _ in range(12):
        require(policy_at(base) == policy)
        proof = prove_run(api, wf, "push", base,
                          lambda value: exact_main_base(value, base, policy),
                          {"FULL_POST", "MAIN_PROOF_DOCS"})
        chain.append(proof)
        if proof.mode == "FULL_POST":
            return chain
        prior = proof.snapshot
        # Failure, missing proof or an unverified old run must never be
        # interpreted as a successfully verified documentation-only step.
        require(len(prior.parents) == 2 and prior.parents[0] == prior.base
                and classify(prior.base, base) == "DOCS_ONLY")
        merged_head(api, prior)
        base = prior.base
    raise Unverified("No bounded full-tested documentation baseline")


def main_mode(api, snapshot, forced):
    """Full by default, even if a prior PR has the same source head."""
    try:
        require(forced is False and snapshot.base != "0" * 40)
        kind = classify(snapshot.base, snapshot.checkout)
        require(kind in {"DOCS_ONLY", "ORDINARY"})
        actual_git_object(api, snapshot.checkout, snapshot.tree, snapshot.parents)
        pr, head = merged_head(api, snapshot)
        wf = workflow_id(api)

        def expected_pr(value):
            checked = oid(value["checkout"])
            return Snapshot("pull_request", pr, snapshot.base, head, checked, snapshot.tree,
                            (snapshot.base, head), snapshot.policy)

        proof = prove_run(api, wf, "pull_request", head, expected_pr,
                          {"FULL", "DOCS_ONLY"} if kind == "DOCS_ONLY" else {"FULL"})
        complete = [proof]
        if kind == "DOCS_ONLY":
            complete.extend(prior_full_baseline(api, wf, snapshot.base, snapshot.policy))
        # Recheck the entire evidence set, not only the first PR's run.
        for used in complete:
            used.still_current(api)
        label = "MAIN_PROOF_DOCS" if kind == "DOCS_ONLY" else "MAIN_PROOF_CODE"
        digest = hashlib.sha256(canonical([asdict(item) for item in complete]).encode()).hexdigest()
        return label, f"verified earlier PR #{pr}, run {proof.run.run}, final attempt {proof.run.attempt}, mode {proof.mode}", digest
    except ERRORS:
        # Do not print arbitrary network response/errors, URLs, logs or tokens.
        return "FULL_POST", "missing eligible verified equivalence; full suite retained", ""


def refresh_mode(api, snapshot, forced, initial, expected_digest):
    require(initial in PROOF_MODES)
    observed, _, digest = main_mode(api, snapshot, forced)
    return initial if observed == initial and bool(digest) and digest == expected_digest else "FULL_POST"


def gate(snapshot, initial, final, run, needs):
    expected = expected_jobs(snapshot.event, initial, final)
    plan = "plan-pr" if snapshot.event == "pull_request" else "plan-main"
    require(set(needs) == JOBS - {"OA CI Gate"})
    for name, job in needs.items():
        require(job["result"] == expected[name])
        if expected[name] == "success":
            require(job["outputs"]["identity"] == snapshot.signature(job_mode(name, initial, final), run))
    require(needs[plan]["outputs"]["mode"] == initial)
    if initial in PROOF_MODES:
        require(needs["post-proof"]["outputs"]["mode"] == final)


def vars_and_event():
    env = os.environ
    body = json.loads(Path(env["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    return actual_event(env, body), body


def output(key, value):
    require(value.isascii() and "\n" not in value and "\r" not in value)
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
        f.write(f"{key}={value}\n")


def selected_mode(env):
    mode = env["OA_MODE"]
    require(mode in MODES)
    return mode


def main():
    try:
        require(len(sys.argv) == 2 and sys.argv[1] in {"plan", "refresh", "gate", "start", "end"})
        verb = sys.argv[1]
        if verb in {"start","end"}:
            # A bounded pre/post interval makes a real step timestamp
            # distinguishable; the proof reader must still verify it.
            time.sleep(1.2)
        snapshot, body = vars_and_event()
        env = os.environ
        name = "OA CI Gate" if env["GITHUB_JOB"] == "gate" else env["GITHUB_JOB"]
        require(name in JOBS)
        run, attempt = integer(int(env["GITHUB_RUN_ID"])), integer(int(env["GITHUB_RUN_ATTEMPT"]))
        if verb == "plan":
            if snapshot.event == "pull_request":
                require(name == "plan-pr")
                current_pr(GitHub(env["GH_TOKEN"]), snapshot)
                mode = "DOCS_ONLY" if classify(snapshot.base, snapshot.checkout) == "DOCS_ONLY" else "FULL"
                reason = "exact whole-tree Markdown-only classification" if mode == "DOCS_ONLY" else "complete PR verification"
            else:
                require(name == "plan-main")
                try:
                    mode, reason, digest = main_mode(GitHub(env["GH_TOKEN"]), snapshot, body["forced"])
                except ERRORS:
                    mode, reason, digest = "FULL_POST", "missing API evidence; full suite retained", ""
                output("proof", digest)
            output("mode", mode)
            print(f"OA plan {snapshot.checkout} tree {snapshot.tree}: {mode}; {reason}")
            return
        mode = selected_mode(env)
        initial = env["OA_INITIAL_MODE"]
        if verb == "refresh":
            require(name == "post-proof" and snapshot.event == "push" and initial in PROOF_MODES and mode == initial
                    and env["OA_PLAN_IDENTITY"] == snapshot.signature(initial, run))
            try:
                final = refresh_mode(GitHub(env["GH_TOKEN"]), snapshot, body["forced"], initial, env["OA_PLAN_PROOF"])
            except ERRORS:
                final = "FULL_POST"
            output("mode", final)
            print(f"OA main proof recheck: {final}; exact tree {snapshot.tree}")
            return
        # For plan/smoke the receipt describes the initial mode. For the
        # remaining jobs it describes the actual effective decision.
        if verb == "gate":
            require(name == "OA CI Gate")
            if snapshot.event == "pull_request":
                current_pr(GitHub(env["GH_TOKEN"]), snapshot)
                require(mode == "FULL" or classify(snapshot.base, snapshot.checkout) == "DOCS_ONLY")
            gate(snapshot, initial, mode, run, json.loads(env["OA_NEEDS"]))
            print(f"OA CI Gate passed actual scope {mode}; exact tree {snapshot.tree}")
            return
        require(mode in MODES and initial in MODES)
        if name in {"plan-pr", "plan-main", "post-smoke"}:
            require(mode == initial)
            planned = expected_jobs(snapshot.event, initial)
        else:
            planned = expected_jobs(snapshot.event, initial, mode)
        require(planned[name] == "success")
        if name in {"verify", "postgres-equivalence", "post-smoke"}:
            require(env["OA_PLAN_IDENTITY"] == snapshot.signature(mode, run))
        marker = "START" if verb == "start" else "END"
        print(f"OA_CI_{marker}_V1 " + canonical(receipt(snapshot, mode, run, attempt, name)), flush=True)
        time.sleep(1.2)
        require(actual_event(env, body) == snapshot)
        if verb == "end":
            output("identity", snapshot.signature(mode, run))

    except ERRORS:
        print("OA CI cannot establish exact plan/checkout/results; no gate pass", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
