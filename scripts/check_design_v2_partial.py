#!/usr/bin/env python3
"""Immutable approved-partial v2 intake; inspect data as text, never execute prototypes."""
import argparse
import hashlib
from html.parser import HTMLParser
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ZIP_SHA = "26717a39cc397248aa0db75c174a7d3d1496cfc0ae2593052d928cd6744afe80"
ZIP_SIZE = 40858
ORIGINALS = {
    "mini-00-nav-roles.html": (25053, "ddc1f51f0607313635dd7ed0e12ca0e55b5fe213e8053327054f0961b76a1798"),
    "tokens.css": (23931, "a9729632f8ecad54a545900bb975c98df87dc19bc520933e07830af4ea663bff"),
    "web-00-nav-dashboard.html": (29066, "b35743638beb387dd4b06b8195bf5c6174901b58ea8263a9a997796f9f355545"),
    "web-07-price-rules.html": (23703, "49cf921faf6cf341e4d28bb767bd6e230d43f84b8fa86132d9d19b9ff573c84a"),
    "web-08-proxy-order.html": (21856, "79d3427bfe45f7518bc721189cbfa0c05d9fad82cdf8c2531674225fa95a5db2"),
    "web-09-demand-board.html": (19943, "a40a4ce70f073676b99ed1c7945110ddf3fada22a40696d6430aaad32a96e22a"),
}
PAGE_MAP = (
    ("core", "web-00", "web-00-nav-dashboard.html", "OA-019", "v1 web-01 三区导航及跨区待办差分"),
    ("core", "mini-00", "mini-00-nav-roles.html", "OA-020", "v1 mini-01 角色分区导航差分"),
    ("delivery", "web-07", "web-07-price-rules.html", "OA-012A", "客户分级与价格规则"),
    ("delivery", "web-08", "web-08-proxy-order.html", "OA-015A", "内部代客订单草稿与来源"),
    ("delivery", "web-09", "web-09-demand-board.html", "OA-013A", "已审批订单需求与采购缺口"),
)
PENDING = (
    ("core", "web-30 / mini-05", "员工登录"),
    ("core", "web-29 / mini-16", "基础手工销售、发运及签拒"),
    ("core", "mini-06", "独立扫码追溯"),
    ("core", "web-20", "模块开关管理"),
    ("delivery", "web-10 / web-11 / web-12", "分拣、配送路线与盘点，原稿仅占位"),
    ("delivery", "其余补稿", "尚无本批交付原件"),
    ("smart", "全部独立智能工具页", "导航示意不等于页面交付"),
)
FIELD_MARKERS = {
    "web-00-nav-dashboard.html": ("跨区待办工作台（三区投影）", "制审过账分离", "食安批次阻断", "默认关闭"),
    "mini-00-nav-roles.html": ("375px", "禁止前端伪造角色切换绕过鉴权", "人工逐行确认前阻断生成草稿"),
    "web-07-price-rules.html": ("客户分级与价格规则台账", "版本详情对比与复核裁定", "待核"),
    "web-08-proxy-order.html": ("统一订单草稿池", "系统按规则重算", "严禁显示采购成本", "未审核", "只读引用"),
    "web-09-demand-board.html": ("原子需求", "合格未锁", "已审批", "未确认", "不产生"),
}
V1_TARGETS = {
    "web-02-purchase-receipt.html", "web-03-batch-stock.html", "web-04-import-delivery.html",
    "web-05-finance-invoice.html", "web-06-project-ledger.html", "mini-01-home.html",
    "mini-02-receipt-photo.html", "mini-03-stockout-scan.html", "mini-04-project.html",
}
FUTURE = {"web-10-picking.html", "web-11-route-delivery.html", "web-12-stock-alert-count.html"}
MINI_PLACEHOLDERS = {
    (100, "#boss"), (102, "#boss-dlv"), (103, "#boss-ai"), (145, "#fin"),
    (147, "#fin-trace"), (192, "#wh-pick"), (195, "#wh-trace"), (243, "#drv-route"),
    (244, "#drv-sign"), (290, "#sales-order"), (291, "#sales-ai"), (336, "#ai-capture"),
    (337, "#ai-confirm"),
}
VOID = set("br input link meta".split())
TAGS = set(
    "html head meta title link style body div strong aside span ul li a br header h1 label input select "
    "option main code section h2 table thead tr th tbody td script nav button tfoot".split()
)
REF_ATTRS = {"href", "src", "srcset", "action", "formaction", "poster", "data", "xlink:href", "background", "ping", "cite"}
CSS_EXTERNAL = re.compile(r"(?i)url\s*\(|@import\b|https?://")
HTML_UNSUPPORTED_DECL = re.compile(r"(?i)<\?xml|<!\s*entity|<!\s*doctype[^>]+(?:system|public)")
MANIFEST = "sources.sha256"
INTAKE = "INTAKE.md"

class GateFailure(ValueError):
    pass

def need(condition, reason):
    if not condition:
        raise GateFailure(reason)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def ordinary(path):
    return path.is_file() and not path.is_symlink()

def safe_text(path):
    need(ordinary(path), f"missing or unsafe file: {path.name}")
    return path.read_bytes().decode("utf-8")

class Document(HTMLParser):
    """Validate this fixed, balanced HTML dialect; no XML, browser or script execution."""
    def __init__(self, name, content):
        super().__init__(convert_charrefs=True)
        self.name = name
        self.refs = []
        self.ids = set()
        self.stack = []
        self.declarations = []
        self.scripts = 0
        need(not HTML_UNSUPPORTED_DECL.search(content), f"unexpected XML/external declaration: {name}")
        self.feed(content)
        self.close()
        need(not self.stack and self.declarations == ["doctype html"], f"unbalanced HTML or missing HTML5 declaration: {name}")

    def handle_decl(self, decl):
        self.declarations.append(decl.lower())

    def handle_pi(self, data):
        raise GateFailure(f"unexpected processing instruction: {self.name}")

    def handle_starttag(self, tag, attrs):
        need(tag in TAGS, f"unexpected tag {tag}: {self.name}")
        line, col = self.getpos()
        col += 1
        if tag not in VOID:
            self.stack.append(tag)
        keys = [k for k, _ in attrs]
        need(len(keys) == len(set(keys)), f"duplicate attribute: {self.name}:{line}")
        a = dict(attrs)
        need(not (tag == "meta" and "http-equiv" in a), f"unexpected meta redirect: {self.name}:{line}")
        if tag == "script":
            self.scripts += 1
        for key, val in attrs:
            if key == "id" or (tag == "a" and key == "name"):
                need(bool(val) and val not in self.ids, f"empty/duplicate fragment id: {self.name}:{line}")
                self.ids.add(val)
            if key in REF_ATTRS:
                need(key == "href" and tag in {"a", "link"} and bool(val),
                     f"unsupported/external resource attribute: {self.name}:{line}")
                if tag == "link":
                    need(val == "./tokens.css" and a.get("rel") == "stylesheet", f"unexpected stylesheet: {self.name}:{line}")
                self.refs.append((tag, val, line, col))
            if key == "style":
                need(not CSS_EXTERNAL.search(val or ""), f"external CSS resource: {self.name}:{line}")

    def handle_startendtag(self, tag, attrs):
        need(tag in VOID, f"unexpected self-closing tag: {self.name}")
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        need(bool(self.stack) and self.stack[-1] == tag, f"unbalanced markup: {self.name}:{self.getpos()[0]}")
        self.stack.pop()

    def handle_data(self, data):
        if self.stack and self.stack[-1] == "style":
            need(not CSS_EXTERNAL.search(data), f"external CSS resource: {self.name}:{self.getpos()[0]}")

def inspect_refs(design, documents):
    rows = []
    counts = {"legacy-v1-path": 0, "future-page": 0, "mini-fragment": 0}
    valid_fragments = 0
    total = 0
    mini_seen = set()
    for name, document in sorted(documents.items()):
        need(sum(1 for tag, ref, _, _ in document.refs if tag == "link" and ref == "./tokens.css") == 1,
             f"missing/duplicate tokens link: {name}")
        for tag, ref, line, col in document.refs:
            total += 1
            path, has_fragment, fragment = ref.partition("#")
            position = f"{line}:{col}"
            if ref.startswith("../design-v1/"):
                target = path.removeprefix("../design-v1/")
                need(tag == "a" and not has_fragment and target in V1_TARGETS,
                     f"unknown legacy reference: {name}:{position}")
                need(ordinary(design / "v1" / target), f"mapped v1 original missing: {target}")
                rows.append((name, position, ref, "../v1/" + target, "legacy-v1-path"))
                counts["legacy-v1-path"] += 1
            elif path.removeprefix("./") in FUTURE and path.startswith("./"):
                need(tag == "a" and not has_fragment, f"invalid future-page reference: {name}:{position}")
                target = design / "v2" / path.removeprefix("./")
                need(not target.exists() and not target.is_symlink(), f"future page is not delivered: {target.name}")
                rows.append((name, position, ref, "NOT_DELIVERED", "future-page"))
                counts["future-page"] += 1
            elif tag == "link":
                need(ref == "./tokens.css", f"unexpected stylesheet: {name}:{position}")
            else:
                need(tag == "a" and (not path or path.startswith("./")), f"unknown or external link: {name}:{position}")
                target = name if not path else path.removeprefix("./")
                need(target in documents and (path or has_fragment), f"unknown local page: {name}:{position}")
                if has_fragment:
                    if fragment in documents[target].ids:
                        valid_fragments += 1
                    else:
                        key = (line, ref)
                        need(name == "mini-00-nav-roles.html" and not path and key in MINI_PLACEHOLDERS and key not in mini_seen,
                             f"unknown, changed or duplicate fragment: {name}:{position}")
                        mini_seen.add(key)
                        rows.append((name, position, ref, "NOT_IMPLEMENTED", "mini-fragment"))
                        counts["mini-fragment"] += 1
    need(mini_seen == MINI_PLACEHOLDERS, "missing listed mini fragment placeholders")
    need(counts == {"legacy-v1-path": 39, "future-page": 18, "mini-fragment": 13}, "exception counts changed")
    need(valid_fragments == 5 and total == 109, "unexpected static reference occurrences")
    return rows, total, valid_fragments, counts

def section(text, name):
    start, end = f"<!-- {name}:start -->", f"<!-- {name}:end -->"
    need(text.count(start) == 1 and text.count(end) == 1 and text.index(start) < text.index(end),
         f"missing or duplicate section: {name}")
    return text.split(start, 1)[1].split(end, 1)[0].strip().splitlines()

def map_rows(prefix):
    return [
        "| 区 | 页键 | 原件 | 工作包 | 生效范围 | 状态 |",
        "|---|---|---|---|---|---|",
        *[f"| {zone} | {key} | [{name}]({prefix}{name}) | {work} | {scope} | approved-partial |"
          for zone, key, name, work, scope in PAGE_MAP],
    ]

def pending_rows():
    return [
        "| 区 | 页键 | 缺稿范围 | 状态 |",
        "|---|---|---|---|",
        *[f"| {zone} | {keys} | {scope} | NOT_DELIVERED |" for zone, keys, scope in PENDING],
    ]

def reference_rows(exceptions):
    return [
        "| 原件 | 行:列（从1起） | 原相对引用 | 解释目标／状态 | 分类 |",
        "|---|---|---|---|---|",
        *[f"| `{name}` | {pos} | `{ref}` | `{target}` | {kind} |" for name, pos, ref, target, kind in exceptions],
    ]

def expected_manifest():
    return "".join(f"{digest}  {name}\n" for name, (_, digest) in sorted(ORIGINALS.items()))

def source_zip(path, originals):
    data = path.read_bytes()
    need(len(data) == ZIP_SIZE and sha(data) == ZIP_SHA, "ZIP provenance mismatch")
    with ZipFile(path) as archive:
        items = archive.infolist()
        expected = {"design-v2/"} | {"design-v2/" + name for name in ORIGINALS}
        need(len(items) == 7 and {i.filename for i in items} == expected, "ZIP paths/duplicates changed")
        need(archive.testzip() is None, "ZIP CRC mismatch")
        for info in items:
            if info.filename == "design-v2/":
                need(info.is_dir() and info.file_size == 0, "ZIP directory mismatch")
            else:
                name = info.filename.removeprefix("design-v2/")
                need(not info.is_dir() and stat.S_ISREG(info.external_attr >> 16) and info.file_size == ORIGINALS[name][0],
                     f"ZIP member type/size mismatch: {name}")
                need(archive.read(info) == originals[name], f"ZIP member bytes mismatch: {name}")
    print(f"PASS: source ZIP {ZIP_SIZE} bytes, SHA-256 {ZIP_SHA}, CRC and 6 member bytes exact.")

def check(root, zip_path=None):
    design = root / "docs" / "design"
    d = design / "v2"
    need(all(x.is_dir() and not x.is_symlink() for x in (root / "docs", design, design / "v1", d)), "missing/unsafe design folders")
    old = design / "design-v1"
    need(not old.exists() and not old.is_symlink(), "do not create a fake original path")
    need({p.name for p in d.iterdir()} == set(ORIGINALS) | {MANIFEST, INTAKE}, "missing or extra v2 file")
    need(safe_text(d / MANIFEST) == expected_manifest(), "approved manifest mismatch")
    originals = {}
    documents = {}
    for name, (length, digest) in ORIGINALS.items():
        path = d / name
        need(ordinary(path), f"missing/unsafe original: {name}")
        content = path.read_bytes()
        need(len(content) == length and sha(content) == digest, f"approved original bytes changed: {name}")
        originals[name] = content
        text = content.decode("utf-8")
        if name == "tokens.css":
            need(not CSS_EXTERNAL.search(text), "external CSS resource")
        else:
            need("[示例]" in text and all(bit in text for bit in FIELD_MARKERS[name]), f"demo/field mapping marker missing: {name}")
            documents[name] = Document(name, text)
    need(sum(map(len, originals.values())) == 143552, "expanded byte count mismatch")
    need(ordinary(design / "v1" / "tokens.css") and (design / "v1" / "tokens.css").read_bytes() == originals["tokens.css"],
         "v2 tokens must match unchanged v1 tokens")
    need(sum(doc.scripts for doc in documents.values()) == 3, "unexpected inline-script count")
    exceptions, refs, valid_fragments, counts = inspect_refs(design, documents)
    intake = safe_text(d / INTAKE)
    readme = safe_text(design / "README.md")
    for name, doc, prefix in (("INTAKE", intake, ""), ("README", readme, "v2/")):
        need("approved-partial" in doc and "NOT_DELIVERED" in doc and "设计未实现" in doc,
             f"partial delivery status missing: {name}")
        need(section(doc, "v2-page-map") == map_rows(prefix), f"page map mismatch: {name}")
        need(section(doc, "v2-not-delivered") == pending_rows(), f"not-delivered map mismatch: {name}")
    need(f"ZIP SHA-256: `{ZIP_SHA}`" in intake and "ZIP 字节数: 40858" in intake and "展开字节数: 143552" in intake,
         "ZIP provenance record missing")
    need(section(intake, "v2-reference-exceptions") == reference_rows(exceptions), "reference exception ledger mismatch")
    if zip_path is not None:
        source_zip(zip_path, originals)
    print("PASS: 6 immutable v2 originals, 143552 bytes; 5 mapped approved-partial pages; v1 tokens exact.")
    print(f"PASS: {refs} static references inspected; {valid_fragments} valid fragments, documented exceptions {counts}.")
    print("NOT RUN: unresolved prototype links are not working links; HTML/JS not executed, no UI/screenshot/device/visual acceptance.")

def self_test(root):
    """Negative cases run against disposable copies; all must exit nonzero."""
    script = Path(__file__).resolve()
    cases = (
        ("changed source", lambda p: (p / "docs/design/v2/tokens.css").write_bytes(b"/* changed */")),
        ("changed source and rewritten manifest", alter_source_and_manifest),
        ("changed manifest", lambda p: (p / "docs/design/v2/sources.sha256").write_text("bad\\n", encoding="utf-8")),
        ("extra future page", lambda p: (p / "docs/design/v2/web-10-picking.html").write_text("invented", encoding="utf-8")),
        ("missing approved page", lambda p: (p / "docs/design/v2/web-07-price-rules.html").unlink()),
        ("missing actual v1 target", lambda p: (p / "docs/design/v1/web-02-purchase-receipt.html").unlink()),
        ("changed page mapping", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "OA-013A | 已审批订单", "OA-999 | 已审批订单")),
        ("changed missing status", lambda p: replace_text(p / "docs/design/README.md", "员工登录 | NOT_DELIVERED", "员工登录 | 已交付")),
        ("changed reference position", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "| 100:11 | `#boss`", "| 100:12 | `#boss`")),
        ("fake legacy directory", lambda p: (p / "docs/design/design-v1").mkdir()),
    )
    for label, modify in cases:
        with tempfile.TemporaryDirectory(prefix="xph-design-v2-negative-") as tmp:
            copy = Path(tmp)
            shutil.copytree(root / "docs" / "design", copy / "docs" / "design")
            modify(copy)
            result = subprocess.run([sys.executable, str(script), "--root", str(copy)],
                                    text=True, capture_output=True, timeout=15, check=False)
            need(result.returncode != 0 and "FAIL:" in result.stdout, f"negative case not rejected: {label}")
            print(f"PASS negative: {label} (exit {result.returncode})")
    # Isolate the reference validator as well, since an original-byte check
    # properly rejects tampering before parsing in the full CLI.
    design = root / "docs" / "design"
    docs = {name: safe_text(design / "v2" / name) for name in ORIGINALS if name.endswith(".html")}
    mini = "mini-00-nav-roles.html"
    mutations = (
        ("external link", mini, 'href="#boss"', 'href="https://example.invalid/"'),
        ("unknown mini fragment", mini, 'href="#boss"', 'href="#unknown"'),
        ("duplicate mini fragment", mini, 'href="#boss-dlv"', 'href="#boss"'),
        ("unknown missing page", mini, 'href="./web-10-picking.html"', 'href="./missing.html"'),
        ("missing real anchor", "web-00-nav-dashboard.html", 'id="smart-intake-todo"', 'id="different"'),
        ("external stylesheet", mini, 'href="./tokens.css"', 'href="https://example.invalid/tokens.css"'),
        ("unexpected XML declaration", mini, '<!DOCTYPE html>', '<!DOCTYPE html SYSTEM "https://example.invalid/">'),
    )
    for name, file, before, after in mutations:
        changed = dict(docs)
        need(before in changed[file], f"negative setup missing: {name}")
        changed[file] = changed[file].replace(before, after, 1)
        try:
            inspect_refs(design, {key: Document(key, val) for key, val in changed.items()})
        except GateFailure:
            print(f"PASS negative reference: {name}")
        else:
            raise GateFailure(f"negative reference accepted: {name}")

def alter_source_and_manifest(root):
    design = root / "docs" / "design" / "v2"
    p = design / "tokens.css"
    previous = sha(p.read_bytes())
    changed = p.read_bytes() + b"\\n/* changed */\\n"
    p.write_bytes(changed)
    replace_text(design / MANIFEST, previous, sha(changed))

def replace_text(path, before, after):
    text = safe_text(path)
    need(before in text, f"negative setup missing: {path.name}")
    path.write_text(text.replace(before, after, 1), encoding="utf-8")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--source-zip", type=Path, help="Optional authorized original ZIP for independent byte comparison.")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    try:
        check(args.root, args.source_zip)
        if args.self_test:
            self_test(args.root)
    except (GateFailure, OSError, UnicodeError, ValueError, TimeoutError) as error:
        print(f"FAIL: {error}")
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
