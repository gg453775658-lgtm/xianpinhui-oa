"""Local synthetic decision fixtures. This is not proof that GitHub ran any job."""
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main, mock
from urllib.error import HTTPError
import copy
from datetime import datetime, timedelta, timezone
import os
import re
import subprocess

import ci_plan as cp
from ci_proof import (JOBS, REPO, REQUIRED, WORKFLOW, Snapshot, Unverified, canonical,
                      current_pr, expected_jobs, job_mode, read_markers, receipt)

WORKFLOW_SOURCE = (Path(__file__).resolve().parent.parent / WORKFLOW).read_text()


def sh(*args, data=None):
    return subprocess.check_output(["git", *args], input=data, stderr=subprocess.DEVNULL).decode().strip()


class GitFixture(TestCase):
    def setUp(self):
        self.root = TemporaryDirectory()
        self.previous = Path.cwd()
        os.chdir(self.root.name)
        sh("init", "-q")
        sh("config", "user.name", "Example CI fixture")
        sh("config", "user.email", "example@example.invalid")
        for path in cp.POLICY:
            self.write(path, "known policy version")
        self.write("docs/old.md", "# [示例] old")
        self.write("docs/normal.md", "# [示例] old")
        self.write("test.css", "/* synthetic ordinary classification fixture */")
        self.base = self.save()
        self.addCleanup(self.root.cleanup)
        self.addCleanup(os.chdir, self.previous)

    def write(self, path, text):
        f = Path(path)
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(text, encoding="utf-8")

    def save(self):
        sh("add", "-A")
        sh("commit", "-qm", "synthetic fixture")
        return sh("rev-parse", "HEAD")

    def reset_base(self):
        # Only this newly created disposable Git fixture.
        sh("reset", "--hard", self.base)
        sh("clean", "-fd")

    def merge_case(self, path="docs/normal.md"):
        self.write(path, "# [示例] next")
        head = self.save()
        tree, _ = cp.commit(head)
        args = ("commit-tree", tree, "-p", self.base, "-p", head)
        test = sh(*args, data=b"synthetic test merge\n")
        after = sh(*args, data=b"synthetic final merge\n")
        policy = cp.policy_at(after)
        pr = Snapshot("pull_request", 31, self.base, head, test, tree, (self.base, head), policy)
        post = Snapshot("push", 0, self.base, after, after, tree, (self.base, head), policy)
        old_tree, old_parents = cp.commit(self.base)
        old = Snapshot("push", 0, "0" * 40, self.base, self.base, old_tree, old_parents, policy)
        return pr, post, old


class ActualGitClassification(GitFixture):
    def test_unicode_spaces_and_document_delete(self):
        self.write("docs/新 说明.md", "有效")
        self.write("docs/sub/new.md", "# [示例]")
        Path("docs/old.md").unlink()
        self.assertEqual(cp.classify(self.base, self.save()), "DOCS_ONLY")

    def test_non_documents_always_full(self):
        for path in ("docs/design/page.html", "docs/theme.css", "docs/photo.png", "README.md",
                     "pnpm-lock.yaml", "pnpm-workspace.yaml", ".node-version", "packages/core.ts",
                     "tests/new.test.mjs", "scripts/new.py", ".github/workflows/other.yml", "unknown"):
            with self.subTest(path=path):
                self.reset_base()
                self.write("docs/normal.md", "# docs too")
                self.write(path, "not a pure document")
                self.assertEqual(cp.classify(self.base, self.save()), "FULL")

    def test_file_modes_binary_and_symlink(self):
        for kind in ("exec", "symlink", "binary", "invalid-utf8", "submodule"):
            with self.subTest(kind=kind):
                self.reset_base()
                f = Path("docs/normal.md")
                if kind == "exec":
                    f.chmod(0o755)
                    sh("update-index", "--chmod=+x", str(f))
                    sh("commit", "-qm", "mode")
                    target = sh("rev-parse", "HEAD")
                elif kind == "submodule":
                    sh("update-index", "--add", "--cacheinfo", "160000," + self.base + ",docs/fake.md")
                    sh("commit", "-qm", "gitlink")
                    target = sh("rev-parse", "HEAD")
                else:
                    if kind == "symlink":
                        f.unlink()
                        f.symlink_to("old.md")
                    else:
                        f.write_bytes(b"\x00" if kind == "binary" else b"\xff")
                    target = self.save()
                self.assertEqual(cp.classify(self.base, target), "FULL")

    def test_rename_cross_domain_and_empty_and_bad_object(self):
        Path("docs/old.md").rename("old.md")
        self.assertEqual(cp.classify(self.base, self.save()), "FULL")
        self.assertEqual(cp.classify(self.base, self.base), "FULL")
        self.assertEqual(cp.classify("0" * 40, self.base), "FULL")
        with mock.patch.object(cp, "git", side_effect=subprocess.CalledProcessError(1, "fixture")):
            self.assertEqual(cp.classify(self.base, self.base), "FULL")

    def test_policy_migration_or_change_always_full(self):
        for filename in cp.POLICY:
            with self.subTest(filename=filename):
                self.reset_base()
                self.write(filename, "changed")
                self.assertEqual(cp.classify(self.base, self.save()), "FULL")
        self.reset_base()
        Path(cp.POLICY[-1]).unlink()
        older = self.save()
        self.write(cp.POLICY[-1], "initial classifier")
        self.assertEqual(cp.classify(older, self.save()), "FULL")

    def test_risk_default_full(self):
        self.write("test.css", "changed")
        head = self.save()
        self.assertEqual(cp.classify(self.base, head), "FULL")
        # Exact injected path models a future approved non-sensitive leaf.
        # It is not permission to classify any production path as ordinary.
        with mock.patch.object(cp, "ORDINARY", frozenset({"test.css"})):
            self.assertEqual(cp.classify(self.base, head), "ORDINARY")


class SimulatedOfficialAPI:
    """Structurally faithful offline data; never calls GitHub or creates actions."""
    def __init__(self, pr, post, old):
        self.responses, self.job_logs = {}, {}
        self.pr = {"number": pr.pr, "state": "closed", "merged": True, "merge_commit_sha": post.checkout,
                   "base": {"ref": "main", "sha": pr.base, "repo": {"full_name": REPO}},
                   "head": {"sha": pr.head, "repo": {"full_name": REPO}}}
        self.responses[f"/pulls/{pr.pr}"] = self.pr
        self.responses[f"/commits/{post.checkout}/pulls"] = [{"number": pr.pr}]
        self.responses["/actions/workflows/verify.yml"] = {"id": 61, "path": WORKFLOW, "state": "active"}
        self.commit(post)
        self.workflow(pr, 100, "DOCS_ONLY")
        self.workflow(old, 90, "FULL_POST")

    def commit(self, snap):
        self.responses[f"/git/commits/{snap.checkout}"] = {
            "sha": snap.checkout, "tree": {"sha": snap.tree}, "parents": [{"sha": p} for p in snap.parents]}

    def workflow(self, snap, run, mode, final=None):
        final = mode if final is None else final
        self.commit(snap)
        item = {"id": run, "run_attempt": 1, "head_sha": snap.head, "event": snap.event,
                "workflow_id": 61, "path": WORKFLOW, "repository": {"full_name": REPO},
                "status": "completed", "conclusion": "success", "created_at": "2026-01-01T00:00:00Z",
                "updated_at": "2026-01-01T01:00:00Z"}
        self.responses[("/actions/workflows/61/runs", snap.event, snap.head)] = {
            "total_count": 1, "workflow_runs": [item]}
        self.responses[f"/actions/runs/{run}"] = copy.deepcopy(item)
        jobs = []
        start = datetime(2026,1,1,tzinfo=timezone.utc)
        ts = lambda value: value.isoformat().replace("+00:00","Z")
        for index, (job, state) in enumerate(sorted(expected_jobs(snap.event, mode, final).items())):
            jid = run * 10 + index
            job_steps, log = [], []
            rec = canonical(receipt(snap, job_mode(job, mode, final), run, 1, job))
            if state == "success":
                for i, step in enumerate(REQUIRED[job], 1):
                    since, until = start + timedelta(seconds=10*i), start + timedelta(seconds=10*i+5)
                    job_steps.append({"name":step, "number":i, "status":"completed","conclusion":"success",
                                      "started_at":ts(since), "completed_at":ts(until)})
                    if step in ("Record actual checkout","Seal actual checkout"):
                        marker = "START" if step == "Record actual checkout" else "END"
                        cmd = "python3 scripts/ci_plan.py " + marker.lower()
                        log.extend([
                            f"{ts(since+timedelta(milliseconds=10))} ##[group]Run {cmd}",
                            f"{ts(since+timedelta(milliseconds=20))} {cmd}",
                            f"{ts(since+timedelta(milliseconds=30))} shell: /usr/bin/bash -e {{0}}",
                            f"{ts(since+timedelta(milliseconds=40))} ##[endgroup]",
                            f"{ts(since+timedelta(seconds=2))} OA_CI_{marker}_V1 {rec}"])
                    else:
                        log.append(f"{ts(since+timedelta(seconds=2))} [示例] ordinary step output")
                self.job_logs[jid] = "\n".join(log)+"\n"
            jobs.append({"name":job,"id":jid,"status":"completed","conclusion":state,
                         "run_id":run,"run_attempt":1,"runner_id":7 if state=="success" else None,
                         "started_at":"2026-01-01T00:00:00Z","completed_at":"2026-01-01T01:00:00Z",
                         "steps":job_steps})
        self.responses[f"/actions/runs/{run}/attempts/1/jobs"]={"total_count":len(jobs),"jobs":jobs}
        return item

    def get(self, path, query=None):
        if path == "/actions/workflows/61/runs":
            return copy.deepcopy(self.responses[(path, query["event"], query["head_sha"])])
        return copy.deepcopy(self.responses[path])

    def logs(self, job_id):
        return self.job_logs[job_id]


class Provenance(GitFixture):
    def setUp(self):
        super().setUp()
        self.pr, self.post, self.before = self.merge_case()
        self.api = SimulatedOfficialAPI(self.pr, self.post, self.before)

    def test_valid_new_document_proof(self):
        self.assertEqual(cp.main_mode(self.api, self.post, False)[0], "MAIN_PROOF_DOCS")

    def test_ordinary_only_if_explicit_and_pr_full(self):
        self.reset_base()
        pr, post, old = self.merge_case("test.css")
        api = SimulatedOfficialAPI(pr, post, old)
        self.assertEqual(cp.main_mode(api, post, False)[0], "FULL_POST")
        with mock.patch.object(cp, "ORDINARY", frozenset({"test.css"})):
            self.assertEqual(cp.main_mode(api, post, False)[0], "FULL_POST")
            api.workflow(pr, 101, "FULL")
            self.assertEqual(cp.main_mode(api, post, False)[0], "MAIN_PROOF_CODE")

    def test_actual_historical_run_metadata_not_new_proof(self):
        # Actual read-only #28/29/30 run, test-merge and two job identifiers,
        # independently verified against the GitHub API/checkout logs by the
        # framework architect. No new CI receipt existed in these runs.
        history = [
            (52807425775, "b4c179671885d6b40d7a5fc07d71e98135016497", 163460203656, 163460203980),
            (52878605550, "2a2161b242b4a3274762720c78e69e02eb81290d", 163701512591, 163701513117),
            (52873883022, "06e652d9cdcdd94a75d2d6b46f598d06f8b8e326", 163685803406, 163685803060),
        ]
        for historic_run, checkout, verify, pg in history:
            with self.subTest(historical=historic_run):
                # Genuine observed checkout value, not a fabricated new seal.
                with self.assertRaises(Unverified):
                    read_markers("git log -1 --format=%H\n" + checkout, {"steps":[]})
                # Overlay just the actual old two-job shape on a synthetic
                # matching current PR fixture. Missing new official receipts
                # are still insufficient, even if all old jobs were green.
                other = copy.deepcopy(self.api)
                existing = other.responses["/actions/runs/100/attempts/1/jobs"]
                existing.update(total_count=2, jobs=[
                    {"name":"verify", "id":verify, "conclusion":"success"},
                    {"name":"postgres-equivalence", "id":pg, "conclusion":"success"}])
                self.assertEqual(cp.main_mode(other, self.post, False)[0], "FULL_POST")

    def test_actual_event_checkout_and_first_policy_migration(self):
        sh("checkout", "--detach", self.pr.checkout)
        env = {"GITHUB_REPOSITORY":REPO, "GITHUB_EVENT_NAME":"pull_request",
               "GITHUB_SHA":self.pr.checkout, "GITHUB_REF":f"refs/pull/{self.pr.pr}/merge"}
        p = copy.deepcopy(self.api.pr)
        p.update(state="open", merged=False)
        body = {"repository":{"full_name":REPO}, "number":self.pr.pr,
                "action":"synchronize", "pull_request":p}
        self.assertEqual(cp.actual_event(env, body), self.pr)
        for field, value in (("GITHUB_SHA", self.pr.head), ("GITHUB_REF", "refs/pull/999/merge"),
                             ("GITHUB_REPOSITORY", "another/repo")):
            with self.subTest(field=field), self.assertRaises(Unverified):
                cp.actual_event({**env,field:value}, body)
        body["pull_request"]["base"]["sha"] = self.pr.head
        with self.assertRaises(Unverified):
            cp.actual_event(env, body)
        sh("checkout", "--detach", self.post.checkout)
        env.update(GITHUB_SHA=self.post.checkout, GITHUB_EVENT_NAME="push", GITHUB_REF="refs/heads/main")
        body = {"repository":{"full_name":REPO}, "after":self.post.checkout, "before":self.post.base,
                "ref":"refs/heads/main", "deleted":False, "forced":False}
        self.assertEqual(cp.actual_event(env, body), self.post)
        self.write("docs/normal.md", "dirty tracked file")
        with self.assertRaises(Unverified):
            cp.actual_event(env, body)

    def test_merge_identity_and_api_fail_closed(self):
        for changed in (replace(self.post, parents=(self.post.base,)),
                        replace(self.post, parents=(self.pr.head, self.post.base)),
                        replace(self.post, tree="1" * 40), replace(self.post, base="0" * 40)):
            self.assertEqual(cp.main_mode(self.api, changed, False)[0], "FULL_POST")
        self.assertEqual(cp.main_mode(self.api, self.post, True)[0], "FULL_POST")
        missing = f"/commits/{self.post.checkout}/pulls"
        self.api.responses[missing].append({"number": 32})
        self.assertEqual(cp.main_mode(self.api, self.post, False)[0], "FULL_POST")
        self.api.responses[missing].pop()
        for branch, prop, bad in (("base", "sha", self.pr.head), ("head", "sha", self.pr.base),
                                   ("base", "ref", "dev"), ("head", "repo", {"full_name": "another/repo"})):
            with self.subTest(prop=prop):
                other = copy.deepcopy(self.api)
                other.responses[f"/pulls/{self.pr.pr}"][branch][prop] = bad
                self.assertEqual(cp.main_mode(other, self.post, False)[0], "FULL_POST")
        for e in (TimeoutError(), HTTPError("https://example.invalid", 403, "fixture", {}, None),
                  HTTPError("https://example.invalid", 404, "fixture", {}, None)):
            with mock.patch.object(self.api, "get", side_effect=e):
                self.assertEqual(cp.main_mode(self.api, self.post, False)[0], "FULL_POST")

    def test_incomplete_baseline_or_run_and_attempt(self):
        incomplete = copy.deepcopy(self.api)
        del incomplete.responses[("/actions/workflows/61/runs", "push", self.before.head)]
        self.assertEqual(cp.main_mode(incomplete, self.post, False)[0], "FULL_POST")
        key = ("/actions/workflows/61/runs", "pull_request", self.pr.head)
        for update in ({"status":"in_progress","conclusion":None}, {"conclusion":"failure"},
                       {"run_attempt":2}, {"workflow_id":62}, {"head_sha":self.pr.base}):
            other = copy.deepcopy(self.api)
            run = copy.deepcopy(other.responses[key]["workflow_runs"][0])
            run.update(update, id=999, created_at="2026-02-01T00:00:00Z")
            rows = other.responses[key]
            rows["workflow_runs"].append(run)
            rows["total_count"] = 2
            self.assertEqual(cp.main_mode(other, self.post, False)[0], "FULL_POST")

    def test_actual_required_job_step_and_receipt(self):
        for kind in ("failure", "cancelled", "skipped", "no_step", "wrong_attempt", "no_runner", "wrong_run"):
            other = copy.deepcopy(self.api)
            rows = other.responses["/actions/runs/100/attempts/1/jobs"]["jobs"]
            job = next(r for r in rows if r["name"] == "plan-pr")
            if kind in {"failure", "cancelled", "skipped"}:
                job["conclusion"] = kind
            elif kind == "no_step":
                job["steps"].pop(2)
            elif kind == "wrong_attempt":
                job["run_attempt"] = 2
            elif kind == "no_runner":
                job["runner_id"] = None
            else:
                job["run_id"] = 1
            self.assertEqual(cp.main_mode(other, self.post, False)[0], "FULL_POST", kind)
        for field, old, new in (("tree", self.pr.tree, "1" * 40), ("head", self.pr.head, self.pr.base),
                                 ("mode", "DOCS_ONLY", "FULL"), ("job", "plan-pr", "verify")):
            other = copy.deepcopy(self.api)
            ident = next(r["id"] for r in other.responses["/actions/runs/100/attempts/1/jobs"]["jobs"] if r["name"] == "plan-pr")
            other.job_logs[ident] = other.job_logs[ident].replace(f'"{field}":"{old}"', f'"{field}":"{new}"')
            self.assertEqual(cp.main_mode(other, self.post, False)[0], "FULL_POST", field)
        for malformed in ("", "OA_CI_START_V1 {}", "OA_CI_END_V1 {}\nOA_CI_START_V1 {}",
                          "OA_CI_START_V1 {}\nOA_CI_START_V1 {}\nOA_CI_END_V1 {}"):
            with self.assertRaises(Unverified):
                read_markers(malformed, {"steps":[]})

    def test_latest_run_attempt_and_final_job_metadata_changed_during_reads(self):
        key = ("/actions/workflows/61/runs", "pull_request", self.pr.head)
        for mutation in ("attempt", "new-run", "job", "step", "detail", "tie", "late-after-baseline"):
            with self.subTest(mutation=mutation):
                api = copy.deepcopy(self.api)
                original, changed = api.logs, False
                def logs(jid):
                    nonlocal changed
                    report = original(jid)
                    if not changed and (mutation != "late-after-baseline" or jid < 1000):
                        changed = True
                        row = api.responses[key]["workflow_runs"][0]
                        if mutation == "attempt":
                            row["run_attempt"] = 2
                            api.responses["/actions/runs/100"]["run_attempt"] = 2
                        elif mutation in {"new-run","tie","late-after-baseline"}:
                            newer = {**row,"id":101,"status":"in_progress","conclusion":None}
                            if mutation != "tie":
                                newer["created_at"] = "2026-01-02T00:00:00Z"
                            api.responses[key]["workflow_runs"].append(newer)
                            api.responses[key]["total_count"] = 2
                            api.responses["/actions/runs/101"] = newer
                        elif mutation == "detail":
                            api.responses["/actions/runs/100"]["conclusion"] = "cancelled"
                        else:
                            jobs = api.responses["/actions/runs/100/attempts/1/jobs"]["jobs"]
                            first = next(j for j in jobs if j["name"] == "plan-pr")
                            if mutation == "job":
                                first["runner_id"] += 1
                            else:
                                first["steps"][0]["completed_at"] = "2026-01-01T00:00:16Z"
                    return report
                with mock.patch.object(api,"logs",side_effect=logs):
                    self.assertEqual(cp.main_mode(api,self.post,False)[0],"FULL_POST")
                self.assertTrue(changed)

    def test_actual_two_level_document_history_needs_latest_success_at_every_link(self):
        # Actual separate Git commits: base FULL -> previous document merge ->
        # current document merge. Only GitHub metadata/logs are simulated.
        first_pr, first_post, old = self.pr,self.post,self.before
        sh("checkout","--detach",first_post.checkout)
        self.base = first_post.checkout
        pr, post, _ = self.merge_case("docs/second.md")
        pr = replace(pr,pr=32)
        api = SimulatedOfficialAPI(pr,post,old)
        api.workflow(first_pr,99,"DOCS_ONLY")
        api.workflow(first_post,91,"MAIN_PROOF_DOCS")
        api.responses[f"/commits/{first_post.checkout}/pulls"]=[{"number":first_pr.pr}]
        api.responses[f"/pulls/{first_pr.pr}"]=copy.deepcopy(self.api.pr)
        self.assertEqual(cp.main_mode(api,post,False)[0],"MAIN_PROOF_DOCS")
        prior_key=("/actions/workflows/61/runs","push",first_post.head)
        for status,conclusion in (("completed","failure"),("completed","cancelled"),("in_progress",None),("queued",None)):
            damaged=copy.deepcopy(api)
            row=damaged.responses[prior_key]["workflow_runs"][0]
            row.update(status=status,conclusion=conclusion)
            damaged.responses["/actions/runs/91"]=copy.deepcopy(row)
            self.assertEqual(cp.main_mode(damaged,post,False)[0],"FULL_POST")
        missing=copy.deepcopy(api)
        del missing.responses[prior_key]
        self.assertEqual(cp.main_mode(missing,post,False)[0],"FULL_POST")
        wrong=copy.deepcopy(api)
        wrong.responses[f"/commits/{first_post.checkout}/pulls"]=[]
        self.assertEqual(cp.main_mode(wrong,post,False)[0],"FULL_POST")
        # A genuinely complete fallback FULL_POST is a valid new baseline,
        # even though its initial plan had been a documentation proof.
        api.workflow(first_post,92,"MAIN_PROOF_DOCS","FULL_POST")
        self.assertEqual(cp.main_mode(api,post,False)[0],"MAIN_PROOF_DOCS")

    def test_receipt_attribution_to_official_step_and_timestamp(self):
        source = self.api.responses["/actions/runs/100/attempts/1/jobs"]["jobs"]
        plan = next(j for j in source if j["name"]=="plan-pr")
        original = self.api.job_logs[plan["id"]]
        self.assertEqual(read_markers(original,plan)["mode"],"DOCS_ONLY")
        lines = original.splitlines()
        index = next(i for i,line in enumerate(lines) if "OA_CI_START_V1 " in line)
        data = lines[index].split(" ",1)[1]
        for kind in ("missing-timestamp","wrong-step","wrong-group","duplicate","ambiguous-second","no-step-window","overlap"):
            with self.subTest(kind=kind):
                api = copy.deepcopy(self.api)
                job = next(j for j in api.responses["/actions/runs/100/attempts/1/jobs"]["jobs"] if j["name"]=="plan-pr")
                altered = lines.copy()
                if kind=="missing-timestamp":
                    altered[index] = data
                elif kind=="wrong-step":
                    altered.pop(index)
                    altered.insert(1,"2026-01-01T00:00:12Z "+data)
                elif kind=="wrong-group":
                    altered[index-4] = altered[index-4].replace("ci_plan.py start","ci_plan.py other")
                elif kind=="duplicate":
                    altered.insert(index+1,altered[index])
                elif kind=="ambiguous-second":
                    altered[index]="2026-01-01T00:00:20.9Z "+data
                elif kind=="no-step-window":
                    next(j for j in job["steps"] if j["name"]=="Record actual checkout")["completed_at"]=None
                else:
                    next(j for j in job["steps"] if j["name"]=="Plan PR")["completed_at"]="2026-01-01T00:00:22Z"
                api.job_logs[plan["id"]]="\n".join(altered)+"\n"
                self.assertEqual(cp.main_mode(api,self.post,False)[0],"FULL_POST")

    def test_post_proof_refresh_rechecks_same_identity_or_requires_real_full(self):
        mode,_,digest=cp.main_mode(self.api,self.post,False)
        self.assertEqual(mode,"MAIN_PROOF_DOCS")
        self.assertTrue(digest)
        self.assertEqual(cp.refresh_mode(self.api,self.post,False,mode,digest),mode)
        self.assertEqual(cp.refresh_mode(self.api,self.post,False,mode,"wrong receipt"),"FULL_POST")
        self.api.workflow(self.pr,101,"DOCS_ONLY")
        self.assertEqual(cp.refresh_mode(self.api,self.post,False,mode,digest),"FULL_POST")

    def test_live_pr_base_and_head(self):
        self.api.pr.update(state="open", merged=False)
        current_pr(self.api, self.pr)
        for where in ("base", "head"):
            before = self.api.pr[where]["sha"]
            self.api.pr[where]["sha"] = "0" * 40
            with self.assertRaises(Unverified):
                current_pr(self.api, self.pr)
            self.api.pr[where]["sha"] = before


class Aggregate(TestCase):
    def test_modes_and_all_required_results(self):
        for event, mode in (("pull_request", "DOCS_ONLY"), ("pull_request", "FULL"), ("push", "FULL_POST"),
                            ("push", "MAIN_PROOF_CODE"), ("push", "MAIN_PROOF_DOCS")):
            snap = Snapshot(event, 31 if event == "pull_request" else 0, "1"*40, "2"*40,
                            "3"*40, "4"*40, ("1"*40, "2"*40), "5"*64)
            jobs = expected_jobs(event, mode)
            needs = {j: {"result": state, "outputs": {"mode": mode, "identity": snap.signature(mode, 100)}}
                     for j, state in jobs.items() if j != "OA CI Gate"}
            cp.gate(snap, mode, mode, 100, needs)
            for job in needs:
                for wrong in ("failure", "cancelled", "skipped", "success"):
                    if wrong != jobs[job]:
                        invalid = copy.deepcopy(needs)
                        invalid[job]["result"] = wrong
                        with self.assertRaises(Unverified):
                            cp.gate(snap, mode, mode, 100, invalid)
            invalid = copy.deepcopy(needs)
            plan = "plan-pr" if event == "pull_request" else "plan-main"
            invalid[plan]["outputs"]["identity"] = "wrong tree"
            with self.assertRaises(Unverified):
                cp.gate(snap, mode, mode, 100, invalid)
            with self.assertRaises(Unverified):
                cp.gate(snap, "unknown", "unknown", 100, needs)

    def test_actual_main_fallback_requires_both_full_jobs_after_proof(self):
        for initial in ("MAIN_PROOF_DOCS","MAIN_PROOF_CODE"):
            snap=Snapshot("push",0,"1"*40,"2"*40,"2"*40,"4"*40,("1"*40,"3"*40),"5"*64)
            final="FULL_POST"
            jobs=expected_jobs("push",initial,final)
            needs={name:{"result":state,"outputs":{"mode":initial if name=="plan-main" else final,
                        "identity":snap.signature(job_mode(name,initial,final),100)}}
                   for name,state in jobs.items() if name!="OA CI Gate"}
            cp.gate(snap,initial,final,100,needs)
            for name in ("verify","postgres-equivalence","post-proof"):
                altered=copy.deepcopy(needs);altered[name]["result"]="skipped"
                with self.assertRaises(Unverified):
                    cp.gate(snap,initial,final,100,altered)
            altered=copy.deepcopy(needs);altered["post-proof"]["outputs"]["mode"]=initial
            with self.assertRaises(Unverified):
                cp.gate(snap,initial,final,100,altered)

    def test_workflow_retains_actual_commands(self):
        validate_workflow(WORKFLOW_SOURCE)

    def test_workflow_changes_do_not_silently_weaken_full_checks(self):
        original = WORKFLOW_SOURCE
        _, original_jobs = workflow_jobs(original)
        self.assertEqual(original.count("    timeout-minutes: 65\n"), 1)
        self.assertIn("    timeout-minutes: 65\n", original_jobs["postgres-equivalence"][0])
        mutations = [
            ("      - name: Unit and loopback integration tests\n        run: pnpm run test\n", ""),
            ("        run: pnpm run test\n", "        run: echo skipped\n"),
            ("        run: pnpm run test\n", "        if: false\n        run: pnpm run test\n"),
            ("needs.plan-pr.outputs.mode == 'FULL'", "needs.plan-pr.outputs.mode == 'DOCS_ONLY'"),
            ("needs.plan-main.outputs.mode == 'FULL_POST'", "needs.plan-main.outputs.mode == 'MAIN_PROOF_DOCS'"),
            ("if: ${{ always() }}", "if: false"),
            ("timeout-minutes: 25", "timeout-minutes: 15"),
            # PG's approved bound is the single 65 value; former bounds
            # and arbitrary neighbouring values are not this exact workflow.
            ("timeout-minutes: 65", "timeout-minutes: 45"),
            ("timeout-minutes: 65", "timeout-minutes: 25"),
            ("timeout-minutes: 65", "timeout-minutes: 15"),
            ("timeout-minutes: 65", "timeout-minutes: 46"),
            ("timeout-minutes: 65", "timeout-minutes: 64"),
            ("timeout-minutes: 65", "timeout-minutes: 66"),
            ("    timeout-minutes: 65", "    timeout-minutes: 65\n    timeout-minutes: 25"),
            ("    timeout-minutes: 65", "    timeout-minutes: 65\n    timeout-minutes: 45"),
            ("python3 scripts/check_design_v2_partial.py --self-test", "python3 scripts/check_design_v2_partial.py"),
            ("--health-retries 12", "--health-retries 1"),
            ("        run: pnpm run test\n", "        # run: pnpm run test\n"),
            ("        run: pnpm run test\n", "          run: pnpm run test\n"),
            ("        run: pnpm run test\n", "        run: pnpm run test:db:postgres\n"),
            ("        run: pnpm run test\n", "        run: pnpm run test && echo passed\n"),
            ("        run: pnpm run test\n", "        run: pnpm run test\n        run: echo changed\n"),
            ("    timeout-minutes: 25", "    timeout-minutes: 25\n    timeout-minutes: 1"),
            ("      actions: read", "      actions: read\n      actions: write"),
            ("          OA_INITIAL_MODE: ${{ steps.plan.outputs.mode }}", "          OA_INITIAL_MODE: invalid"),

            ("branches: [main]\npermissions", "branches: [main, feat/**]\npermissions"),
        ]
        for before, after in mutations:
            with self.subTest(change=before, replacement=after):
                self.assertIn(before, original)
                self.assertNotEqual(before, after)
                with self.assertRaises(AssertionError):
                    validate_workflow(original.replace(before, after, 1))


def workflow_jobs(text):
    """Strict parser for this workflow's checked YAML block layout.

    It is intentionally not a permissive YAML implementation. Unrecognized
    layout fails the regression; changes to the workflow/guard get a new
    review. No additional package is downloaded in the CI plan.
    """
    prefix, job_text = text.split("\njobs:\n")
    chunks = re.split(r"(?m)^  ([A-Za-z][A-Za-z0-9-]*):\n", job_text)
    assert chunks[0] == "" and len(chunks) % 2 == 1
    result = {}
    for i in range(1, len(chunks), 2):
        name, block = chunks[i], chunks[i+1]
        assert name not in result
        head, body = block.split("    steps:\n")
        steps = re.split(r"(?m)^      - (uses|name): ([^\n]+)\n", body)
        assert steps[0] == "" and len(steps) % 3 == 1
        result[name] = (head, [(steps[j], steps[j+1], steps[j+2]) for j in range(1, len(steps), 3)])
    return prefix, result


def fields(block, indent):
    """Fixed indentation, unique scalar/mapping key, no alias/unknown root."""
    rows = re.split(r"(?m)^" + " "*indent + r"([A-Za-z][A-Za-z0-9_-]*):(?: ([^\n]*))?\n", "\n"+block)
    assert rows[0] == "\n" and len(rows) % 3 == 1
    out = {}
    for i in range(1,len(rows),3):
        key, value, tail = rows[i:i+3]
        assert key not in out
        assert all(not line or line.startswith(" "*(indent+2)) for line in tail.splitlines())
        out[key]=(value,tail)
    return out


def scalar(entry):
    value, tail=entry
    assert value is not None and not tail
    return value


def mapping(entry, indent):
    value, body=entry
    assert value is None
    return {key:scalar(row) for key,row in fields(body,indent).items()}




def step_command(block):
    lines = block.splitlines()
    positions = [i for i, line in enumerate(lines) if line.startswith("        run: ")]
    assert len(positions) == 1 and not any(line.startswith("        if:") for line in lines)
    i = positions[0]
    value = lines[i].removeprefix("        run: ")
    if value == "|":
        return "\n".join(line.removeprefix("          ") for line in lines[i+1:])
    assert i == len(lines)-1
    return value


def validate_workflow(text):
    prefix, jobs = workflow_jobs(text)
    assert prefix == """name: Verify OA engineering foundation
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, ready_for_review]
  push:
    branches: [main]
permissions:
  contents: read
concurrency:
  group: ${{ github.event_name == 'pull_request' && format('oa-verify-pr-{0}', github.event.pull_request.number) || format('oa-verify-main-{0}', github.sha) }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}"""
    assert set(jobs) == {"plan-pr","plan-main","verify","postgres-equivalence","post-smoke","post-proof","gate"}
    full_condition = """    if: >-
      ${{ always() && !cancelled() &&
          ((needs.plan-pr.result == 'success' && needs.plan-main.result == 'skipped' && needs.plan-pr.outputs.mode == 'FULL' &&
            needs.post-smoke.result == 'skipped' && needs.post-proof.result == 'skipped') ||
           (needs.plan-main.result == 'success' && needs.plan-pr.result == 'skipped' && needs.plan-main.outputs.mode == 'FULL_POST' &&
            needs.post-smoke.result == 'skipped' && needs.post-proof.result == 'skipped') ||
           (needs.plan-main.result == 'success' && needs.plan-pr.result == 'skipped' && needs.post-proof.result == 'success' &&
            needs.post-proof.outputs.mode == 'FULL_POST' &&
            ((needs.plan-main.outputs.mode == 'MAIN_PROOF_DOCS' && needs.post-smoke.result == 'skipped') ||
             (needs.plan-main.outputs.mode == 'MAIN_PROOF_CODE' && needs.post-smoke.result == 'success')))) }}
"""
    checkout = "actions/checkout@11d5960a326750d5838078e36cf38b85af677262"
    setup = "actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020"
    common = [("Record actual checkout","python3 scripts/ci_plan.py start")]
    end = [("Seal actual checkout","python3 scripts/ci_plan.py end")]
    static = [
        ("Architecture document gate (retained)","python3 scripts/check_architecture_docs.py"),
        ("Approved design v1 gate (retained)","python3 scripts/check_design_v1.py"),
        ("Approved design v2 gate including self-test","python3 scripts/check_design_v2_partial.py --self-test"),
        ("CI decision regression tests","python3 scripts/test_ci_plan.py")]
    install = [
        ("Install pinned pnpm","npm install --global --ignore-scripts pnpm@11.25.0"),
        ("Check toolchain",'test "$(node --version)" = "v$(cat .node-version)"\ntest "$(pnpm --version)" = "11.25.0"'),
        ("Frozen install","pnpm install --frozen-lockfile --ignore-scripts"),
        ("Prepare pinned Prisma migration engine only","pnpm run db:prepare")]
    expected = {
        "plan-pr":[("Plan PR","python3 scripts/ci_plan.py plan")]+common+static+end,
        "plan-main":[("Plan main","python3 scripts/ci_plan.py plan")]+common+static+end,
        "verify":common+install+[("Typecheck","pnpm run typecheck"),("Lint","pnpm run lint"),
                                ("Unit and loopback integration tests","pnpm run test"),("Build","pnpm run build")]+end,
        "postgres-equivalence":common+install+[("Actual PostgreSQL migration and same invariants","pnpm run test:db:postgres")]+end,
        "post-smoke":common+install+[("Build","pnpm run build"),("Existing health tests","node --test tests/health.test.mjs")]+end,
        "post-proof":[("Refresh main proof","python3 scripts/ci_plan.py refresh")]+common+end,
        "gate":[("Check exact results","python3 scripts/ci_plan.py gate")]+common+end,
    }
    plan_mode="${{ needs.plan-pr.outputs.mode || needs.plan-main.outputs.mode }}"
    final_mode="${{ needs.post-proof.outputs.mode || needs.plan-pr.outputs.mode || needs.plan-main.outputs.mode }}"
    original_id="${{ needs.plan-pr.outputs.identity || needs.plan-main.outputs.identity }}"
    effective_id="${{ needs.post-proof.outputs.identity || needs.plan-pr.outputs.identity || needs.plan-main.outputs.identity }}"
    gate_needs="[plan-pr, plan-main, verify, postgres-equivalence, post-smoke, post-proof]"
    for name, (head, steps) in jobs.items():
        h=fields(head,4)
        heavy=name in {"verify","postgres-equivalence","post-smoke"}
        plans=name in {"plan-pr","plan-main"}
        keys={"if","runs-on","timeout-minutes"}
        if plans or name in {"post-proof","gate"}:
            keys.add("permissions")
            perms={"contents":"read","pull-requests":"read"}
            if name in {"plan-main","post-proof"}:perms["actions"]="read"
            assert mapping(h["permissions"],6)==perms
        if name=="gate":
            keys.update(("name","needs"))
            assert scalar(h["needs"])==gate_needs and scalar(h["name"])=="OA CI Gate"
        else:
            keys.add("outputs")
            out={"identity":"${{ steps.seal.outputs.identity }}"}
            if plans:out["mode"]="${{ steps.plan.outputs.mode }}"
            if name=="plan-main":out["proof"]="${{ steps.plan.outputs.proof }}"
            if name=="post-proof":out["mode"]="${{ steps.refresh.outputs.mode }}"
            assert mapping(h["outputs"],6)==out
            if not plans:
                keys.add("needs")
                want="[plan-pr, plan-main, post-smoke, post-proof]" if name in {"verify","postgres-equivalence"} else "[plan-pr, plan-main, post-smoke]" if name=="post-proof" else "[plan-pr, plan-main]"
                assert scalar(h["needs"])==want
        if heavy:
            keys.add("env")
            assert mapping(h["env"],6)=={"OA_PLAN_IDENTITY":original_id if name=="post-smoke" else effective_id}
        if name=="postgres-equivalence":keys.add("services")
        assert set(h)==keys
        assert scalar(h["runs-on"])=="ubuntu-latest"
        approved_timeout={"postgres-equivalence":65,"verify":25,"post-smoke":25,
                          "plan-pr":10,"plan-main":10,"post-proof":10,"gate":10}[name]
        assert scalar(h["timeout-minutes"])==str(approved_timeout)
        mode="${{ steps.plan.outputs.mode }}" if plans else "${{ steps.refresh.outputs.mode }}" if name=="post-proof" else plan_mode if name=="post-smoke" else final_mode
        initial="${{ steps.plan.outputs.mode }}" if plans else "${{ needs.plan-main.outputs.mode }}" if name=="post-proof" else plan_mode
        expected_order=[("uses",checkout)]+[("name",title) for title,_ in expected[name]]
        if heavy:expected_order.insert(2,("uses",setup))
        assert [(kind,title) for kind,title,_ in steps]==expected_order
        for kind,title,block in steps:
            f=fields(block,8)
            if kind=="uses":
                assert set(f)=={"with"}
                continue
            want={"run"}
            env=None
            step_id=None
            if title in {"Record actual checkout","Seal actual checkout"}:
                env={"OA_INITIAL_MODE":initial,"OA_MODE":mode}
                if title=="Seal actual checkout":step_id="seal"
            elif title in {"Plan PR","Plan main"}:
                env={"GH_TOKEN":"${{ github.token }}"};step_id="plan"
            elif title=="Refresh main proof":
                env={"GH_TOKEN":"${{ github.token }}","OA_PLAN_PROOF":"${{ needs.plan-main.outputs.proof }}",
                     "OA_PLAN_IDENTITY":"${{ needs.plan-main.outputs.identity }}",
                     "OA_INITIAL_MODE":initial,"OA_MODE":initial};step_id="refresh"
            elif title=="Check exact results":
                env={"GH_TOKEN":"${{ github.token }}","OA_NEEDS":"${{ toJSON(needs) }}",
                     "OA_INITIAL_MODE":initial,"OA_MODE":mode}
            elif title=="Actual PostgreSQL migration and same invariants":
                env={"XPH_ALLOW_PG_FIXTURE":"ISOLATED_TEST_ONLY",
                     "XPH_PG_FIXTURE_URL":"postgresql://postgres@127.0.0.1:${{ job.services.postgres.ports[5432] }}/xph_oa_ci"}
            if env is not None:
                want.add("env");assert mapping(f["env"],10)==env
            if step_id is not None:
                want.add("id");assert scalar(f["id"])==step_id
            assert set(f)==want
        # Each gate independently has exactly its original named commands.
        assert [(title,step_command(block)) for kind,title,block in steps if kind=="name"] == expected[name]
        uses = [(title,block) for kind,title,block in steps if kind=="uses"]
        assert uses[0] == (checkout, """        with:
          ref: ${{ github.sha }}
          fetch-depth: 0
          persist-credentials: false
""")
        heavy = name in {"verify","postgres-equivalence","post-smoke"}
        assert uses[1:] == ([(setup,"        with:\n          node-version-file: .node-version\n")] if heavy else [])
        assert f"    timeout-minutes: {approved_timeout}\n" in head
        assert "    runs-on: ubuntu-latest\n" in head
        if name in {"verify","postgres-equivalence"}:
            assert h["if"] == (">-", full_condition.removeprefix("    if: >-\n"))
        elif name == "gate":
            assert scalar(h["if"])=="${{ always() }}" and scalar(h["name"])=="OA CI Gate"
            assert "    needs: [plan-pr, plan-main, verify, postgres-equivalence, post-smoke, post-proof]\n" in head
        elif name in {"plan-pr","plan-main"}:
            event = "pull_request" if name=="plan-pr" else "push"
            assert scalar(h["if"])==f"github.event_name == '{event}'"
        elif name == "post-proof":
            assert h["if"]==(">-", """      ${{ always() && !cancelled() && github.event_name == 'push' &&
          needs.plan-main.result == 'success' && needs.plan-pr.result == 'skipped' &&
          ((needs.plan-main.outputs.mode == 'MAIN_PROOF_DOCS' && needs.post-smoke.result == 'skipped') ||
          (needs.plan-main.outputs.mode == 'MAIN_PROOF_CODE' && needs.post-smoke.result == 'success')) }}
""")
            assert "    needs: [plan-pr, plan-main, post-smoke]\n" in head
            assert "      actions: read\n" in head
        else:
            assert h["if"]==(">-", """      ${{ always() && !cancelled() && needs.plan-main.result == 'success' &&
          needs.plan-pr.result == 'skipped' && needs.plan-main.outputs.mode == 'MAIN_PROOF_CODE' }}
""")
    service=fields(jobs["postgres-equivalence"][0],4)["services"]
    assert service==(None, """      postgres:
        image: postgres:17.9
        env:
          POSTGRES_HOST_AUTH_METHOD: trust
          POSTGRES_DB: xph_oa_ci
        ports:
          - 5432/tcp
        options: >-
          --health-cmd "pg_isready -U postgres -d xph_oa_ci"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 12
""")
    for forbidden in ("pull_request_target","continue-on-error","feat/**","paths-ignore","actions: write"):
        assert forbidden not in text


if __name__ == "__main__":
    main(verbosity=2)
