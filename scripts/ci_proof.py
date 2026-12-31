"""Read-only, bounded official Actions evidence. Missing evidence never grants a shortcut."""
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
import hashlib
import json
import re
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

REPO = "gg453775658-lgtm/xianpinhui-oa"
WORKFLOW = ".github/workflows/verify.yml"
MODES = {"FULL", "FULL_POST", "DOCS_ONLY", "MAIN_PROOF_CODE", "MAIN_PROOF_DOCS"}
JOBS = {"plan-pr", "plan-main", "verify", "postgres-equivalence", "post-smoke", "post-proof", "OA CI Gate"}
STATIC = (
    "Architecture document gate (retained)",
    "Approved design v1 gate (retained)",
    "Approved design v2 gate including self-test",
    "CI decision regression tests",
)
INSTALL = (
    "Install pinned pnpm",
    "Check toolchain",
    "Frozen install",
    "Prepare pinned Prisma migration engine only",
)
REQUIRED = {
    "plan-pr": ("Plan PR", "Record actual checkout", *STATIC, "Seal actual checkout"),
    "plan-main": ("Plan main", "Record actual checkout", *STATIC, "Seal actual checkout"),
    "verify": ("Record actual checkout", *INSTALL, "Typecheck", "Lint",
               "Unit and loopback integration tests", "Build", "Seal actual checkout"),
    "postgres-equivalence": ("Record actual checkout", *INSTALL,
                              "Actual PostgreSQL migration and same invariants", "Seal actual checkout"),
    "post-smoke": ("Record actual checkout", *INSTALL, "Build", "Existing health tests", "Seal actual checkout"),
    "post-proof": ("Refresh main proof", "Record actual checkout", "Seal actual checkout"),
    "OA CI Gate": ("Check exact results", "Record actual checkout", "Seal actual checkout"),
}


class Unverified(ValueError):
    """No sufficiently complete evidence for the requested decision."""


def require(condition):
    if not condition:
        raise Unverified("Evidence incomplete or inconsistent")


def oid(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9a-f]{40}", value))
    return value


def integer(value):
    require(type(value) is int and value > 0)
    return value


def object_id(obj, name):
    return oid(obj[name]["sha"])


@dataclass(frozen=True)
class Snapshot:
    event: str
    pr: int
    base: str
    head: str
    checkout: str
    tree: str
    parents: tuple
    policy: str

    def signature(self, mode, run):
        require(mode in MODES)
        return hashlib.sha256(canonical({"snapshot": asdict(self), "mode": mode, "run": run}).encode()).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def receipt(snapshot, mode, run, attempt, job):
    require(mode in MODES and job in JOBS)
    return {"schema": 1, "repository": REPO, "workflow": WORKFLOW,
            "snapshot": asdict(snapshot), "mode": mode, "run": integer(run),
            "attempt": integer(attempt), "job": job}


PROOF_MODES = {"MAIN_PROOF_CODE", "MAIN_PROOF_DOCS"}


def expected_jobs(event, initial, final=None):
    final = initial if final is None else final
    require((event == "pull_request" and initial in {"FULL", "DOCS_ONLY"})
            or (event == "push" and initial in MODES - {"FULL", "DOCS_ONLY"}))
    require(final == initial or (initial in PROOF_MODES and final == "FULL_POST"))
    active = {"OA CI Gate", "plan-pr" if event == "pull_request" else "plan-main"}
    if final in {"FULL", "FULL_POST"}:
        active.update(("verify", "postgres-equivalence"))
    if initial in PROOF_MODES:
        active.add("post-proof")
    if initial == "MAIN_PROOF_CODE":
        active.add("post-smoke")
    return {j: "success" if j in active else "skipped" for j in JOBS}


def job_mode(name, initial, final):
    return initial if name in {"plan-pr", "plan-main", "post-smoke"} else final


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class GitHub:
    """No remote instructions executed, no credentials sent to signed log storage."""
    def __init__(self, token):
        require(isinstance(token, str) and bool(token))
        self.token = token
        self.opener = build_opener(NoRedirect())

    def _read(self, url, authenticated, limit):
        headers = ({"Authorization": "Bearer " + self.token,
                    "X-GitHub-Api-Version": "2022-11-28", "Accept": "application/vnd.github+json"}
                   if authenticated else {})
        with self.opener.open(Request(url, headers=headers), timeout=8) as response:
            require(response.status == 200)
            body = response.read(limit + 1)
            require(len(body) <= limit)
            return body

    def _url(self, path, query=None):
        require(path.startswith("/") and all(c not in path for c in ("?", "#", "\\", "..")))
        return "https://api.github.com/repos/" + REPO + path + ("?" + urlencode(query) if query else "")

    def get(self, path, query=None):
        return json.loads(self._read(self._url(path, query), True, 8 * 1024 * 1024))

    def logs(self, job_id):
        try:
            return self._read(self._url(f"/actions/jobs/{integer(job_id)}/logs"),
                              True, 8 * 1024 * 1024).decode("utf-8")
        except HTTPError as error:
            require(error.code == 302)
            target = error.headers.get("Location", "")
            parsed = urlsplit(target)
            # The fixed official GitHub jobs endpoint, not a PR or artifact,
            # supplies this one signed URL. Unknown storage domains fail closed.
            require(parsed.scheme == "https" and parsed.port in (None, 443)
                    and parsed.username is None and parsed.password is None
                    and parsed.hostname is not None
                    and (parsed.hostname.endswith(".actions.githubusercontent.com")
                         or re.fullmatch(r"productionresultssa[0-9]+\.blob\.core\.windows\.net", parsed.hostname)))
            return self._read(target, False, 8 * 1024 * 1024).decode("utf-8")


def current_pr(api, snapshot):
    pr = api.get(f"/pulls/{snapshot.pr}")
    require(pr["number"] == snapshot.pr and pr["state"] == "open" and pr["merged"] is False
            and pr["base"]["ref"] == "main" and pr["base"]["repo"]["full_name"] == REPO
            and pr["base"]["sha"] == snapshot.base and pr["head"]["sha"] == snapshot.head)


def merged_head(api, snapshot):
    require(snapshot.event == "push" and len(snapshot.parents) == 2 and snapshot.parents[0] == snapshot.base)
    pulls = api.get(f"/commits/{snapshot.checkout}/pulls", {"per_page": 2})
    require(isinstance(pulls, list) and len(pulls) == 1)
    number = integer(pulls[0]["number"])
    pr = api.get(f"/pulls/{number}")
    require(pr["number"] == number and pr["merged"] is True and pr["state"] == "closed"
            and pr["merge_commit_sha"] == snapshot.checkout and pr["base"]["ref"] == "main"
            and pr["base"]["repo"]["full_name"] == REPO and pr["base"]["sha"] == snapshot.base
            and pr["head"]["repo"]["full_name"] == REPO and pr["head"]["sha"] == snapshot.parents[1])
    return number, oid(pr["head"]["sha"])


def workflow_id(api):
    wf = api.get("/actions/workflows/verify.yml")
    require(wf["path"] == WORKFLOW and wf["state"] == "active")
    return integer(wf["id"])


def timestamp(value):
    require(isinstance(value, str)
            and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,9})?Z", value))
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


@dataclass(frozen=True)
class RunIdentity:
    run: int
    attempt: int
    created: str
    updated: str


def run_identity(row, wf, event, head):
    require(row["event"] == event and row["head_sha"] == head and row["workflow_id"] == wf
            and row["path"] == WORKFLOW and row["repository"]["full_name"] == REPO
            and row["status"] == "completed" and row["conclusion"] == "success")
    require(timestamp(row["updated_at"]) >= timestamp(row["created_at"]))
    return RunIdentity(integer(row["id"]), integer(row["run_attempt"]), row["created_at"], row["updated_at"])


def run_for(api, wf, event, head):
    listing = api.get(f"/actions/workflows/{wf}/runs",
                      {"event": event, "head_sha": head, "per_page": 100})
    runs = listing["workflow_runs"]
    require(isinstance(runs, list) and listing["total_count"] == len(runs) and 0 < len(runs) <= 100)
    require(len({integer(r["id"]) for r in runs}) == len(runs))
    require(all(r["event"] == event and r["head_sha"] == head and r["workflow_id"] == wf
                and r["path"] == WORKFLOW and r["repository"]["full_name"] == REPO for r in runs))
    newest = max(timestamp(r["created_at"]) for r in runs)
    latest = [r for r in runs if timestamp(r["created_at"]) == newest]
    require(len(latest) == 1)  # ambiguous timestamps cannot prove latest order
    identity = run_identity(latest[0], wf, event, head)
    detail = api.get(f"/actions/runs/{identity.run}")
    require(run_identity(detail, wf, event, head) == identity)
    return identity


@dataclass(frozen=True)
class RunProof:
    workflow: int
    event: str
    head: str
    run: RunIdentity
    initial: str
    mode: str
    snapshot: Snapshot
    jobs_hash: str

    def still_current(self, api):
        expected = expected_jobs(self.event, self.initial, self.mode)
        jobs = job_list(api, self.run)
        verified = exact_jobs(jobs, self.run.run, self.run.attempt, expected)
        require(job_hash(verified) == self.jobs_hash)
        require(run_for(api, self.workflow, self.event, self.head) == self.run)


def job_list(api, run):
    return api.get(f"/actions/runs/{run.run}/attempts/{run.attempt}/jobs", {"per_page": 100})


def exact_jobs(result, run, attempt, expected):
    rows = result["jobs"]
    require(isinstance(rows, list) and result["total_count"] == len(rows) == len(expected))
    by_name = {r["name"]: r for r in rows}
    require(set(by_name) == set(expected) and len({integer(r["id"]) for r in rows}) == len(rows))
    for name, job in by_name.items():
        require(job["run_id"] == run and job["run_attempt"] == attempt and job["status"] == "completed"
                and job["conclusion"] == expected[name])
        integer(job["id"])
        if expected[name] == "success":
            integer(job["runner_id"])
            require(job["started_at"] and job["completed_at"] and job["started_at"] <= job["completed_at"])
            wanted = REQUIRED[name]
            actual = [step for step in job["steps"] if step["name"] in wanted]
            require([step["name"] for step in actual] == list(wanted)
                    and all(step["status"] == "completed" and step["conclusion"] == "success" for step in actual))
            numbers = [integer(step["number"]) for step in actual]
            require(numbers == sorted(set(numbers)))
    return by_name


def job_hash(jobs):
    fields = ("id", "name", "run_id", "run_attempt", "status", "conclusion",
              "runner_id", "started_at", "completed_at")
    step_fields = ("number", "name", "status", "conclusion", "started_at", "completed_at")
    identity = []
    for name in sorted(jobs):
        row = jobs[name]
        identity.append([*[row.get(key) for key in fields],
                         [[step.get(key) for key in step_fields] for step in row.get("steps", [])]])
    return hashlib.sha256(canonical(identity).encode()).hexdigest()


TIMED_LINE = re.compile(r"^([0-9T:.Z-]+Z) (.*)$")
SGR = re.compile(r"\x1b\[[0-9;]*m")


def read_markers(log, job):
    # Official logs provide whole-job bytes, not independent per-step files.
    # Attribute a receipt only via a unique exact command header and a
    # timestamp in the safe interior of its successful official step.
    lines = []
    for line in log.splitlines():
        match = TIMED_LINE.fullmatch(line)
        lines.append((timestamp(match[1]), SGR.sub("", match[2])) if match else (None, line))
    seen = {}
    for i, (when, line) in enumerate(lines):
        if "OA_CI_START_V1 " not in line and "OA_CI_END_V1 " not in line:
            continue
        match = re.fullmatch(r"OA_CI_(START|END)_V1 (.{1,4096})", line)
        require(match is not None and when is not None)
        name, data = match.groups()
        require(name not in seen and (name == "START" or "START" in seen))
        seen[name] = (i, json.loads(data, object_pairs_hook=unique_pairs))
    require(set(seen) == {"START", "END"} and seen["START"][1] == seen["END"][1])
    numbers = [integer(step["number"]) for step in job["steps"]]
    require(numbers == sorted(set(numbers)))
    for kind, step_name in (("START", "Record actual checkout"), ("END", "Seal actual checkout")):
        i = seen[kind][0]
        marker_time = lines[i][0]
        steps = [step for step in job["steps"] if step["name"] == step_name]
        require(len(steps) == 1)
        step = steps[0]
        require(step["status"] == "completed" and step["conclusion"] == "success")
        started, completed = timestamp(step["started_at"]), timestamp(step["completed_at"])
        require(started + timedelta(seconds=1) < marker_time < completed)
        for other in job["steps"]:
            if other["number"] == step["number"]:
                continue
            if other["conclusion"] == "skipped" and other.get("started_at") is None and other.get("completed_at") is None:
                continue
            begin, finish = timestamp(other["started_at"]), timestamp(other["completed_at"])
            require(begin <= finish and (marker_time < begin or marker_time >= finish + timedelta(seconds=1)))
        command = "python3 scripts/ci_plan.py " + kind.lower()
        groups = [j for j, (_, line) in enumerate(lines) if line == "##[group]Run " + command]
        require(len(groups) == 1)
        group = groups[0]
        require(group+1 < i and lines[group+1][1] == command and lines[group][0] is not None
                and lines[group+1][0] is not None and started <= lines[group][0] <= lines[group+1][0] < marker_time)
        heads = [(j, line) for j, (_, line) in enumerate(lines[group+2:i], group+2)
                 if line.startswith("##[group]") or line == "##[endgroup]"]
        require(len(heads) == 1 and heads[0][1] == "##[endgroup]")
        end = heads[0][0]
        require(lines[end][0] is not None and lines[group+1][0] <= lines[end][0] < marker_time
                and all(not line.strip() for _, line in lines[end+1:i]))
    return seen["END"][1]


def unique_pairs(pairs):
    obj = {}
    for k, v in pairs:
        require(k not in obj)
        obj[k] = v
    return obj


def actual_git_object(api, sha, tree, parents):
    obj = api.get(f"/git/commits/{oid(sha)}")
    require(obj["sha"] == sha and object_id(obj, "tree") == tree
            and tuple(oid(p["sha"]) for p in obj["parents"]) == parents)


def prove_run(api, wf, event, head, expected_snapshot, allowed_modes):
    run = run_for(api, wf, event, head)
    first_results = job_list(api, run)
    require(first_results["total_count"] == len(first_results["jobs"]) == len(JOBS))
    by_name = {job["name"]: job for job in first_results["jobs"]}
    require(set(by_name) == JOBS)
    plan = "plan-pr" if event == "pull_request" else "plan-main"
    plan_log = read_markers(api.logs(by_name[plan]["id"]), by_name[plan])
    gate_log = read_markers(api.logs(by_name["OA CI Gate"]["id"]), by_name["OA CI Gate"])
    initial, final = plan_log["mode"], gate_log["mode"]
    require(final in allowed_modes)
    snapshot = expected_snapshot(plan_log["snapshot"])
    require(snapshot.event == event and snapshot.head == head)
    actual_git_object(api, snapshot.checkout, snapshot.tree, snapshot.parents)
    jobs = exact_jobs(first_results, run.run, run.attempt, expected_jobs(event, initial, final))
    for job_name, job in jobs.items():
        if job["conclusion"] == "success":
            if job_name == plan:
                seen = plan_log
            elif job_name == "OA CI Gate":
                seen = gate_log
            else:
                seen = read_markers(api.logs(job["id"]), job)
            require(canonical(seen) == canonical(receipt(snapshot, job_mode(job_name, initial, final),
                                                         run.run, run.attempt, job_name)))
    proof = RunProof(wf, event, head, run, initial, final, snapshot, job_hash(jobs))
    proof.still_current(api)
    return proof
