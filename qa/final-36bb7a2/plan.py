"""Frozen final-only QA plan, never runs tests."""
import collections
import csv
import json
import re
import subprocess
from pathlib import Path

BUSINESS_SHA="36bb7a2f5ec7c1368b0fb328d307faccf1fe9043"
BUSINESS_TREE="d1f0bdae6e5714307835205bdc2c4b8dac5cd086"
BRANCH="qa/oa-final-36bb7a2"
MAIN="tests/postgres.dbtest.mjs"
SIDE="tests/delivery/demand-board-postgres.mjs"
PG_MANIFEST="docs/qa-final-acceptance-pg-groups.tsv"
SQLITE_MANIFEST="docs/qa-final-acceptance-sqlite-files.tsv"
HASHES={
 MAIN:"deea8d3b5dd30607f6666c3dbfc67b0320b4d1de",
 SIDE:"efea1f94e3f742d5e962cd018e05c5d6f43eeca0",
 PG_MANIFEST:"b88264182cf1a0f35dff8854f9fbe837dbbeece1",
 SQLITE_MANIFEST:"833f034499b58cbc510d851b1b1771b6778f39fa",
 ".github/workflows/verify.yml":"307f0adc23d25387682d2353744322a9cff56dd7",
 "docs/smart/evidence/sb2-local/model-file-sha256.json":"ecb2a8e78f7bc6da509bc9a949509c6c5f9a4930",
}
SHARDS={
 "S01":["G01","G02","G03","G04"], "S02":["G05","G06","G07","G08"],
 "S03":["G09","G10","G11","G12"], "S04":["G13","G14","G15","G16"],
 "S05":["G17","G18","G19","G23","G24"], "S06":["G20"],
 "S07":["G21","G25"], "S08":["G22"], "S09":["G26"], "S10":["G27","G28","G29"],
}
RANGES={
 "G01":[11,13],"G02":[15,16],"G03":[18,19,21],"G04":[24,25],
 "G05":[28,29],"G06":[32,33],"G07":[36,37,38],"G08":[41,42],
 "G09":[45,46],"G10":[49,50],"G11":[53,54],"G12":[57,58,59],
 "G13":[62,63],"G14":[66,67],"G15":[70,71],"G16":[74],
 "G17":[77,78],"G18":[80],"G19":[82],"G20":[84,86,87],
 "G21":[90,93,96],"G22":[99,101,104],"G23":[107],"G24":[110],"G25":[112],
 "G26":[115],"G27":[122],"G28":[7],"G29":[127],
}
UI_ENTRIES={
 "quality-flow":["tests/ui/browser-fixture.mjs","--quality-flow"],
 "warehouse-native":["tests/ui/warehouse-native.mjs"],
 "drafts-browser":["tests/ui/drafts-browser.mjs"],
 "reverse-browser":["tests/ui/reverse-browser.mjs"],
 "finance-browser":["tests/ui/finance-browser.mjs"],
 "next-026-027-028":["tests/ui/next-candidate-browser-native.mjs"],
 "next-029":["tests/ui/next-candidate-fulfillment.mjs"],
}

def require(condition,reason):
 if not condition: raise RuntimeError(reason)

def git(root,*args):
 return subprocess.check_output(["git","-C",str(root),*args],text=True).strip()

def verify_source(root):
 require(git(root,"rev-parse","HEAD")==BUSINESS_SHA,"Wrong business commit")
 require(git(root,"rev-parse","HEAD^{tree}")==BUSINESS_TREE,"Wrong business tree")
 require(not git(root,"status","--porcelain","--untracked-files=no"),"Tracked business bytes changed")
 for name,sha in HASHES.items():
  require(git(root,"rev-parse","HEAD:"+name)==sha,"Frozen blob mismatch: "+name)
  require(git(root,"hash-object",name)==sha,"Actual source bytes differ: "+name)

def read_manifest(root,path):
 with (root/path).open("r",encoding="utf-8",newline="") as f:
  return list(csv.DictReader(f,delimiter="\t"))

def declarations(root):
 rows=read_manifest(root,PG_MANIFEST)
 require(len(rows)==54 and [int(r["manifest_ordinal"]) for r in rows]==list(range(1,55)),"54 exact ordered declarations")
 require(len({r["test_name"] for r in rows})==54,"Duplicate full name")
 require(collections.Counter(g for span in SHARDS.values() for g in span)==collections.Counter(RANGES.keys()),"Group coverage overlap or missing")
 text={p:(root/p).read_bytes().splitlines(keepends=True) for p in (MAIN,SIDE)}
 by_group=collections.defaultdict(list)
 for r in rows:
  group,source,line=r["group"],r["source_path"],int(r["source_line"])
  require(source==(SIDE if group=="G28" else MAIN),"Wrong declaration file")
  raw=text[source][line-1].decode("utf-8")
  require(raw.startswith("test('"+r["test_name"]+"',"),"Full name / range mismatch: "+group)
  by_group[group].append(line)
 require(dict(by_group)==RANGES,"Frozen range mismatch")
 for path,lines in text.items():
  actual=[i for i,line in enumerate(lines,1) if re.match(rb"^test\(",line)]
  expected=[int(r["source_line"]) for r in rows if r["source_path"]==path]
  require(actual==expected,"Unexpected top-level declaration: "+path)
 require(text[MAIN][124].decode().strip()=="import './delivery/demand-board-postgres.mjs';","D-B3a import position changed")
 require(sum(b"import './delivery/demand-board-postgres.mjs'" in b for b in text[MAIN])==1,"D-B3a import not unique")
 require(text[MAIN][119].strip()==b"});","Recovery body extent changed")
 require(text[SIDE][7].strip().endswith(b"));"),"D-B3a complete body extent changed")
 return rows,text[MAIN]

def sqlite_files(root):
 rows=read_manifest(root,SQLITE_MANIFEST)
 expected=sorted(r["source_path"] for r in rows)
 tracked=sorted(p for p in git(root,"ls-files","tests").splitlines() if p.endswith(".test.mjs"))
 found=sorted(str(p.relative_to(root)) for p in (root/"tests").rglob("*.test.mjs") if p.is_file())
 require(len(expected)==56 and len(set(expected))==56,"Expected 56 SQLite files")
 require(expected==tracked==found,"Actual recursive SQLite entry list differs")
 return expected

def shard_source(root,shard):
 rows,lines=declarations(root)
 selected=[r for r in rows if r["group"] in SHARDS[shard]]
 skip=set()
 for r in rows:
  group,line=r["group"],int(r["source_line"])
  if r["source_path"]!=MAIN or group in SHARDS[shard]:continue
  skip.update(range(line,121) if line==115 else [line])
 if "G28" not in SHARDS[shard]:skip.add(125)
 result=b"".join(line for i,line in enumerate(lines,1) if i not in skip)
 actual=[line for line in result.splitlines(keepends=True) if line.startswith(b"test(")]
 chosen=[lines[int(r["source_line"])-1] for r in selected if r["source_path"]==MAIN]
 require(actual==chosen,"Generated source changed declaration bytes")
 require((b"import './delivery/demand-board-postgres.mjs';" in result)==("G28" in SHARDS[shard]),"D-B3a import coverage")
 if "G26" in SHARDS[shard]:require(b"".join(lines[114:120]) in result,"Full recovery body absent")
 return selected,result

def verify_plan(root):
 verify_source(root)
 rows,_=declarations(root);files=sqlite_files(root)
 selected=[r for shard in SHARDS for r in shard_source(root,shard)[0]]
 require(collections.Counter(r["test_name"] for r in selected)==collections.Counter(r["test_name"] for r in rows),"54 names must occur once")
 for args in UI_ENTRIES.values():require((root/args[0]).is_file(),"Missing original UI entry")
 return {"business_sha":BUSINESS_SHA,"business_tree":BUSINESS_TREE,"sqlite_files":files,
  "pg_shards":{k:[r["test_name"] for r in shard_source(root,k)[0]] for k in SHARDS},
  "ui_entries":UI_ENTRIES}

def verify_controller(root):
 require(git(root,"rev-parse","HEAD^")==BUSINESS_SHA,"QA commit not direct append to frozen source")
 paths=git(root,"diff","--name-only",BUSINESS_SHA,"HEAD").splitlines()
 workflow=".github/workflows/oa-final-qa-36bb7a2.yml"
 require(workflow in paths and all(p==workflow or p.startswith("qa/final-36bb7a2/") for p in paths),"QA commit out of scope")
 require(not git(root,"status","--porcelain","--untracked-files=no"),"Controller tracked bytes changed")
 return paths

if __name__=="__main__":
 import argparse
 p=argparse.ArgumentParser();p.add_argument("business",type=Path);p.add_argument("--controller",type=Path);a=p.parse_args()
 if a.controller: print("QA controller paths:",verify_controller(a.controller))
 print(json.dumps(verify_plan(a.business),ensure_ascii=False,indent=2))
