"""Prepare approved public CPU assets in a runner-local private directory, never upload them."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import tarfile
import urllib.request

from plan import verify_source,require

WHEEL_HASH="2c17f675a25ebd0675f703f7b82777ea92db0c360bd55a5c6b2dfaad7bc3f260"
MODELS={
 "PP-OCRv5_mobile_det":"50446e5d01ac2a73d5319c89513281f6578414c888c602f9af13f93feefffc58",
 "PP-OCRv5_mobile_rec":"566b9512b34e34a9f0db54d87b51fa5a0b9ed2cf1ab7e49728cc0b8b5a64f414",
}
PUBLIC_MODEL_ROOT="https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/"
MODEL_FILES={"inference.json","inference.pdiparams","inference.yml"}
PINNED={"paddlepaddle":"3.2.0","paddleocr":"3.3.0","paddlex":"3.3.13","opencv-contrib-python":"4.10.0.84","Pillow":"13.0.0"}


def run(*args,env=None):
 subprocess.run([str(x) for x in args],check=True,env=env)


def sha(path):
 with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()


def prepare(business,out):
 verify_source(business)
 require(sys.version_info[:2]==(3,12) and sys.platform=="linux" and platform.machine()=="x86_64","Approved CPU package requires Linux x86_64 CPython3.12")
 require(os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("GITHUB_REF")=="refs/heads/qa/oa-final-36bb7a2","Only approved QA execution")
 out.mkdir(mode=0o700,parents=True,exist_ok=False)
 # Use the ORIGINAL unprivileged user/network namespace mechanism, with standard
 # runner permissions. Do not change AppArmor, sysctl, namespaces policy, or product fallback.
 parent=os.readlink("/proc/self/ns/net")
 run("/usr/bin/unshare","--user","--map-root-user","--net",sys.executable,"-c",
     "import os,sys; assert os.readlink('/proc/self/ns/net')!=sys.argv[1]",parent)
 env_dir=out/"venv";run(sys.executable,"-m","venv",env_dir)
 python=env_dir/"bin"/"python"
 wheel_dir=out/"wheel";wheel_dir.mkdir(mode=0o700)
 run(python,"-m","pip","download","--no-deps","--only-binary=:all:","--timeout","60","--retries","2",
     "--index-url","https://www.paddlepaddle.org.cn/packages/stable/cpu/","--dest",wheel_dir,"paddlepaddle==3.2.0")
 wheels=list(wheel_dir.glob("*.whl"));require(len(wheels)==1 and sha(wheels[0])==WHEEL_HASH,"Official CPU wheel checksum mismatch")
 # Wheel is fixed by SHA; direct top-level runtime packages use recorded exact versions,
 # installed from official public PyPI. Transitive resolution is not falsely described as frozen.
 run(python,"-m","pip","install","--no-cache-dir","--timeout","60","--retries","2","--index-url","https://pypi.org/simple",wheels[0],
     *[k+"=="+v for k,v in PINNED.items() if k!="paddlepaddle"])
 run(python,"-m","pip","check")
 run(python,"-c","import importlib.metadata as m,json,sys; p=json.loads(sys.argv[1]); a={k:m.version(k) for k in p}; assert a==p; print('Approved OCR runtime versions',a)",json.dumps(PINNED))
 manifest=json.loads((business/"docs/smart/evidence/sb2-local/model-file-sha256.json").read_text())
 require(set(manifest)=={f"{n}/{x}" for n in MODELS for x in MODEL_FILES},"Unexpected six-file approved manifest")
 models=out/"models";models.mkdir(mode=0o700)
 for name,wanted in MODELS.items():
  archive=out/(name+"_infer.tar")
  url=PUBLIC_MODEL_ROOT+name+"_infer.tar"
  with urllib.request.urlopen(url,timeout=120) as response,archive.open("xb") as target:
   # Only download documented model URL and enforce bounded official model archive size.
   total=0
   while data:=response.read(1024*1024):
    total+=len(data);require(total<=256*1024*1024,"Official model archive size exceeded")
    target.write(data)
  require(sha(archive)==wanted,"Approved official tar checksum mismatch: "+name)
  d=models/name;d.mkdir(mode=0o700)
  with tarfile.open(archive,"r:*") as tar:
   for filename in sorted(MODEL_FILES):
    chosen=[m for m in tar.getmembers() if Path(m.name).name==filename and m.isfile()]
    require(len(chosen)==1 and 0<chosen[0].size<=128*1024*1024,"Invalid official model member")
    source=tar.extractfile(chosen[0]);require(source is not None,"Unreadable official model member")
    dest=d/filename
    with source,dest.open("xb") as f:
     while chunk:=source.read(1024*1024):f.write(chunk)
    require(sha(dest)==manifest[f"{name}/{filename}"],"Approved model file checksum mismatch")
    dest.chmod(0o444)
  d.chmod(0o555)
 (models/"approved-model-files.json").write_text(json.dumps(manifest,sort_keys=True),encoding="utf-8")
 (models/"approved-model-files.json").chmod(0o444);models.chmod(0o555)
 print("Approved CPU wheel + two archive checksums and six model files verified; model assets remain runner-local.")
 print("Original unprivileged isolated network namespace preflight succeeded; actual product strict OCR still required.")


if __name__=="__main__":
 p=argparse.ArgumentParser();p.add_argument("business",type=Path);p.add_argument("output",type=Path);a=p.parse_args()
 prepare(a.business.resolve(),a.output.resolve())
