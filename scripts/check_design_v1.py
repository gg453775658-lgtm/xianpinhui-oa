#!/usr/bin/env python3
"""Check the approved, offline-only v1 design input; never execute its HTML."""
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
D = ROOT / "docs/design/v1"
PAGES = ("web-01-dashboard", "web-02-purchase-receipt", "web-03-batch-stock",
         "web-04-import-delivery", "web-05-finance-invoice", "web-06-project-ledger",
         "mini-01-home", "mini-02-receipt-photo", "mini-03-stockout-scan", "mini-04-project")
FILES = {p + ".html" for p in PAGES} | {"tokens.css", "tokens.md", "print-spec.md", "README.md"}

def require(ok, message):
    if not ok:
        raise SystemExit("FAIL: " + message)

class Refs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
    def handle_starttag(self, tag, attrs):
        for k,v in attrs:
            if k in {"href","src","action","srcset"}:
                self.paths.append(v or "")

def main():
    require(not D.is_symlink(), "symlink not permitted")
    check = (D / "sources.sha256").read_text(encoding="utf-8").splitlines()
    names = set()
    for line in check:
        m = re.fullmatch(r"([a-f0-9]{64})  ([-a-zA-Z0-9.]+)", line)
        require(m is not None, "invalid manifest line")
        digest,name = m.groups()
        require(name in FILES and name not in names, "unlisted/duplicate source")
        names.add(name)
        path = D / name
        require(path.is_file() and not path.is_symlink(), "missing source: " + name)
        require(hashlib.sha256(path.read_bytes()).hexdigest() == digest, "changed source: " + name)
    require(names == FILES, "incomplete original package")
    require({p.name for p in D.iterdir()} == FILES | {"sources.sha256","INTAKE.md"}, "unexpected v1 asset")
    intake = (D / "INTAKE.md").read_text(encoding="utf-8")
    for page in PAGES:
        name = page + ".html"
        html = (D / name).read_text(encoding="utf-8")
        require("(" + name + ")" in intake and "[示例]" in html, "page map or demo label missing: " + page)
        parser = Refs()
        parser.feed(html)
        require("./tokens.css" in parser.paths, "no shared tokens: " + page)
        for target in parser.paths:
            if target.startswith("#"):
                continue
            dest = target.removeprefix("./").split("#",1)[0]
            require(dest in FILES and "/" not in dest, "unapproved link in " + name)
    print("PASS: 14 original assets match manifest; 10 pages mapped; local references and demo markers checked.")
    print("NOT RUN: UI implementation, browser/device visual acceptance, physical printing.")
if __name__ == "__main__":
    main()
