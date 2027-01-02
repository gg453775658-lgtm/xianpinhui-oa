"""Run original final product test entry points once; no business test edits."""
import argparse
import collections
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

from plan import (BUSINESS_SHA,BUSINESS_TREE,BRANCH,SHARDS,UI_ENTRIES,require,git,
                  verify_source,verify_controller,verify_plan,sqlite_files,shard_source)

HERE=Path(__file__).resolve().parent
GOOD_ZERO=("failed","cancelled","skipped","todo")


def runtime_identity(controller):
 require(os.environ.get("GITHUB_ACTIONS")=="true","This script runs only on the authorized Actions job")
 require(os.environ.get("GITHUB_REF")=="refs/heads/"+BRANCH,"Wrong QA branch")
 require(os.environ.get("GITHUB_EVENT_NAME")=="push","Only branch creation push")
 require(os.environ.get("GITHUB_RUN_ATTEMPT")=="1","No automatic rerun")
 require(os.environ.get("GITHUB_SHA")==git(controller,"rev-parse","HEAD"),"Wrong controller ref")
 verify_controller(controller)
 event=json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
 require(event.get("created") is True and event.get("ref")=="refs/heads/"+BRANCH,"Not first dedicated branch push")
 return {"business_sha":BUSINESS_SHA,"business_tree":BUSINESS_TREE,
  "controller_sha":os.environ["GITHUB_SHA"],"run_id":os.environ["GITHUB_RUN_ID"],"attempt":"1"}


def metadata(controller,business):
 result=runtime_identity(controller);verify_source(business)
 result["workflow_scope"]="independent-final-qa-not-official-ci-gate"
 return result


def stream(command,root,log,env=None):
 print("Starting original command:", " ".join(str(v) for v in command),flush=True)
 start=time.monotonic()
 with log.open("xb") as out:
  p=subprocess.Popen([str(x) for x in command],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
  with p.stdout as data:
   for chunk in iter(data.readline,b""):
    out.write(chunk);sys.stdout.buffer.write(chunk);sys.stdout.buffer.flush()
  rc=p.wait()
 return {"exit":rc,"elapsed_seconds":round(time.monotonic()-start,3),
    "log_sha256":hashlib.sha256(log.read_bytes()).hexdigest()}


def good_counts(event):
 c=event.get("counts",{})
 return (event.get("success") is True and type(c.get("tests")) is int and c["tests"]>0
   and c.get("passed")==c["tests"] and all(c.get(k)==0 for k in GOOD_ZERO))


def check_report(path,expected_files,expected_names=None):
 require(path.is_file(),"No Node reporter output")
 lines=[json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
 global_rows=[r for r in lines if r.get("kind")=="summary" and r.get("file") is None]
 require(len(global_rows)==1,"Exactly one cumulative Node summary required")
 final=global_rows[0]
 files=[r for r in lines if r.get("kind")=="summary" and r.get("file") is not None]
 top=[r for r in lines if r.get("kind")=="top"]
 bad=[r for r in lines if r.get("kind")=="interrupted"]
 require(not bad,"Test stream interrupted")
 if expected_names is None:
  require(collections.Counter(r["file"] for r in files)==collections.Counter(expected_files),"56 actual file summaries missing / duplicated")
 else:
  if files:require(collections.Counter(r["file"] for r in files)==collections.Counter(expected_files),"Unexpected temporary test entry")
  require(collections.Counter(r["name"] for r in top)==collections.Counter(expected_names),"Selected original top-level names missing / duplicated")
  require(final.get("counts",{}).get("topLevel")==len(expected_names),"Wrong actual top-level count")
  require(all(r.get("passed") is True for r in top),"A selected top-level test failed")
 require(good_counts(final),"Non-passing overall Node summary")
 require(all(good_counts(r) for r in files),"Non-passing file summary")
 return {"counts":final["counts"],"file_count":len(files),
    "files":[{"file":r["file"],"counts":r["counts"],"success":r["success"]} for r in files],
    "top_level_names":sorted(r["name"] for r in top) if expected_names is not None else None,
    "node_reporter_sha256":hashlib.sha256(path.read_bytes()).hexdigest()}


def write_result(out,result):
 out.parent.mkdir(parents=True,exist_ok=True)
 with out.open("x",encoding="utf-8") as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write("\n")
 print("FINAL EXECUTION METADATA",json.dumps(result,ensure_ascii=False),flush=True)


def run_business(a):
 root=a.business.resolve();controller=a.controller.resolve()
 out=a.result.resolve();tmp=a.work.resolve();tmp.mkdir(parents=True,exist_ok=False)
 info=metadata(controller,root)
 result={**info,"kind":a.kind,"id":a.id,"success":False,"paddle_setup_exit":a.paddle_exit}
 generated=None
 try:
  plan=verify_plan(root)
  if a.kind=="sqlite":
   require(a.id=="sqlite","Wrong SQLite slot")
   result["qualification"]={}
   for command in ("typecheck","lint","build"):
    result["qualification"][command]=stream(["pnpm","run",command],root,tmp/(command+".log"))
   require(result["qualification"]["build"]["exit"]==0,"Build failed; SQLite not started")
   expected_files=plan["sqlite_files"];expected_names=None;entry="tests/**/*.test.mjs"
   require(os.environ.get("OA_FINAL_REQUIRE_PADDLE")=="1","Strict real OCR required for SQLite")
  else:
   require(a.kind=="pg" and a.id in SHARDS,"Unknown PG shard")
   require(os.environ.get("XPH_ALLOW_PG_FIXTURE")=="ISOLATED_TEST_ONLY","No isolated PG authorization")
   import urllib.parse as urlparse
   url=urlparse.urlparse(os.environ["XPH_PG_FIXTURE_URL"])
   require(url.scheme=="postgresql" and url.hostname=="127.0.0.1" and url.path=="/xph_oa_ci","Non-isolated PG URL refused")
   selected,raw=shard_source(root,a.id);result["groups"]=SHARDS[a.id]
   expected_names=[r["test_name"] for r in selected]
   generated=root/"tests"/(".qa-final-36bb7a2-"+a.id+".dbtest.mjs")
   with generated.open("xb") as f:f.write(raw)
   entry=str(generated.relative_to(root));expected_files=[entry]
   if "G22" in SHARDS[a.id]:require(os.environ.get("OA_FINAL_REQUIRE_PADDLE")=="1","Strict real OCR required for G22")
   result["generated_entry_sha256"]=hashlib.sha256(raw).hexdigest()
  eventfile=tmp/"report.jsonl"
  command=["node","--test","--test-concurrency=1","--test-reporter=tap","--test-reporter-destination=stdout",
           "--test-reporter="+(HERE/"reporter.mjs").as_uri(),"--test-reporter-destination="+str(eventfile),entry]
  result["execution"]=stream(command,root,tmp/"actual.tap")
  if eventfile.is_file():
   observed=[json.loads(line) for line in eventfile.read_text(encoding="utf-8").splitlines() if line.strip()]
   result["observed_node_summaries"]=[{"file":x.get("file"),"counts":x.get("counts"),"success":x.get("success")} for x in observed if x.get("kind")=="summary"]
   if expected_names is not None:
    result["observed_top_level_results"]=[{"name":x.get("name"),"passed":x.get("passed")} for x in observed if x.get("kind")=="top"]
  result["coverage"]=check_report(eventfile,expected_files,expected_names)
  require(result["execution"]["exit"]==0,"Original test process failed")
  require(a.paddle_exit==0,"Paddle preparation/namespace failed; no OCR claim")
  if a.kind=="sqlite":require(all(x["exit"]==0 for x in result["qualification"].values()),"Original qualification not fully passing")
  verify_source(root)
  result["success"]=True
 except Exception as e:
  # Missing/incomplete execution is failure, without serializing fixture contents.
  result["failure"]=str(e)[:300]
 finally:
  if generated is not None and generated.exists():generated.unlink()
  write_result(out,result)
 return 0 if result["success"] else 1


def run_ui(a):
 root=a.business.resolve();controller=a.controller.resolve();tmp=a.work.resolve()
 tmp.mkdir(parents=True,exist_ok=False)
 result={**metadata(controller,root),"kind":"ui","id":"ui","success":False,
    "paddle_setup_exit":a.paddle_exit,"browser_setup_exit":a.browser_exit,"entries":{}}
 png_root=tmp/"screenshots";png_root.mkdir()
 raw_root=tmp/"ui-private";raw_root.mkdir()
 total_png_bytes=0
 try:
  verify_plan(root);require(os.environ.get("OA_FINAL_REQUIRE_PADDLE")=="1","Strict real OCR required for UI")
  for name,args in UI_ENTRIES.items():
   dest=raw_root/name;dest.mkdir()
   env={**os.environ,"XPH_UI_FIXTURE":"ISOLATED_TEST_ONLY","XPH_UI_SCREEN_DIR":str(dest)}
   execution=stream(["node",*args],root,tmp/(name+".log"),env)
   # Only real PNGs produced by the existing test script; do not package any other files.
   png=[p for p in dest.rglob("*.png") if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(dest.resolve())]
   share=png_root/name;share.mkdir()
   for f in sorted(png):
    size=f.stat().st_size
    require(8<size<=16*1024*1024 and total_png_bytes+size<=128*1024*1024,"Screenshot evidence size bound exceeded")
    with f.open("rb") as image:
     require(image.read(8)==b"\x89PNG\r\n\x1a\n","Non-PNG file is not shareable")
     image.seek(0);raw=image.read()
    target=share/f.relative_to(dest);target.parent.mkdir(parents=True,exist_ok=True)
    with target.open("xb") as copied:copied.write(raw)
    total_png_bytes+=size
   execution["png_count"]=len(png)
   result["entries"][name]=execution
  require(set(result["entries"])==set(UI_ENTRIES),"UI entry not actually attempted")
  require(all(x["exit"]==0 for x in result["entries"].values()),"One or more original UI entries failed")
  for name,val in result["entries"].items():
   if name!="warehouse-native":require(val["png_count"]>0,"No real browser screenshot observed: "+name)
  require(a.paddle_exit==a.browser_exit==0,"Browser/model isolation setup failed")
  verify_source(root);result["success"]=True
 except Exception as e:
  result["failure"]=str(e)[:300]
 finally:write_result(a.result.resolve(),result)
 return 0 if result["success"] else 1


def aggregate(a):
 root=a.business.resolve();controller=a.controller.resolve()
 result={**metadata(controller,root),"kind":"backend-summary","id":"aggregate","success":False}
 result["job_conclusions"]={k:os.environ.get(v) for k,v in {"preflight":"QA_PREFLIGHT_RESULT","sqlite":"QA_SQLITE_RESULT","postgres":"QA_PG_RESULT"}.items()}
 try:
  plan=verify_plan(root);expected={"sqlite",*["pg-"+k for k in SHARDS]}
  found=list(a.artifacts.glob("*.json"));require({p.stem for p in found}==expected and len(found)==len(expected),"Missing or extra execution reports")
  all_seen=[]
  result["jobs"]={}
  for p in found:
   val=json.loads(p.read_text());slot=p.stem.removeprefix("pg-")
   for k in ("business_sha","business_tree","controller_sha","run_id","attempt"):
    require(val.get(k)==result[k],"Evidence identity mismatch: "+slot)
   require(val.get("id")==slot and val.get("success") is True,"Non-passing execution report: "+slot)
   require(val.get("execution",{}).get("exit")==0,"Actual original command did not pass: "+slot)
   cov=val.get("coverage",{});counts=cov.get("counts",{})
   require(good_counts({"counts":counts,"success":True}),"Non-passing counts: "+slot)
   result["jobs"][slot]=counts
   if slot=="sqlite":
    require(val.get("kind")=="sqlite" and cov.get("file_count")==56,"SQLite file count mismatch")
    require(collections.Counter(x["file"] for x in cov.get("files",[]))==collections.Counter(plan["sqlite_files"]),"SQLite real coverage mismatch")
    require(set(val.get("qualification",{}))=={"typecheck","lint","build"} and all(x["exit"]==0 for x in val["qualification"].values()),"Original qualification missing/failing")
    require(val.get("paddle_setup_exit")==0,"SQLite OCR setup failed")
   else:
    require(val.get("kind")=="pg" and val.get("groups")==SHARDS[slot],"PG grouping mismatch")
    names=cov.get("top_level_names") or []
    require(collections.Counter(names)==collections.Counter(plan["pg_shards"][slot]),"PG actual names mismatch: "+slot)
    if slot=="S08":require(val.get("paddle_setup_exit")==0,"G22 OCR setup failed")
    all_seen.extend(names)
  require(len(all_seen)==54 and collections.Counter(all_seen)==collections.Counter(n for group in plan["pg_shards"].values() for n in group),"Not 54 unique real PG declarations")
  result["pg_top_level"]=54;result["sqlite_files"]=56
  require(all(v=="success" for v in result["job_conclusions"].values()),"An actual upstream Actions job was not successful");result["success"]=True
 except Exception as e:result["failure"]=str(e)[:300]
 finally:write_result(a.result.resolve(),result)
 return 0 if result["success"] else 1


if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("kind",choices=["sqlite","pg","ui","aggregate"])
 p.add_argument("--id",default="");p.add_argument("--business",type=Path,required=True);p.add_argument("--controller",type=Path,required=True)
 p.add_argument("--result",type=Path,required=True);p.add_argument("--work",type=Path);p.add_argument("--artifacts",type=Path)
 p.add_argument("--paddle-exit",type=int,default=0);p.add_argument("--browser-exit",type=int,default=0)
 a=p.parse_args()
 sys.exit(aggregate(a) if a.kind=="aggregate" else run_ui(a) if a.kind=="ui" else run_business(a))
