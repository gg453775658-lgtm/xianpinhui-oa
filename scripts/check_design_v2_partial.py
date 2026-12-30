#!/usr/bin/env python3
"""Full Muse-approved design v2 intake. Static data checks only; never execute HTML/JS."""
import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ZIP_SHA = "cbeaf713707c0ad555a23da3eff00ab90141c74668eb52ac33e428401fef1638"
ZIP_SIZE = 182500
ZIP_EXPANDED = 560481
# Preserve the separately approved original six-member partial source anchor.
PARTIAL_ZIP_SHA = "26717a39cc397248aa0db75c174a7d3d1496cfc0ae2593052d928cd6744afe80"
PARTIAL_ZIP_SIZE = 40858
PARTIAL_EXPANDED = 143552
PARTIAL_ORIGINALS = {
    "mini-00-nav-roles.html": [25053,"ddc1f51f0607313635dd7ed0e12ca0e55b5fe213e8053327054f0961b76a1798"],
    "tokens.css": [23931,"a9729632f8ecad54a545900bb975c98df87dc19bc520933e07830af4ea663bff"],
    "web-00-nav-dashboard.html": [29066,"b35743638beb387dd4b06b8195bf5c6174901b58ea8263a9a997796f9f355545"],
    "web-07-price-rules.html": [23703,"49cf921faf6cf341e4d28bb767bd6e230d43f84b8fa86132d9d19b9ff573c84a"],
    "web-08-proxy-order.html": [21856,"79d3427bfe45f7518bc721189cbfa0c05d9fad82cdf8c2531674225fa95a5db2"],
    "web-09-demand-board.html": [19943,"a40a4ce70f073676b99ed1c7945110ddf3fada22a40696d6430aaad32a96e22a"],
}
ORIGINALS = {
    "README.md": [24291,"249941c28f837a64ff0482801a0684ad614cb360fccab4bf9caff3ecd9c9d35c"],
    "label-print-spec.md": [9769,"14a9616b07a143353f05053b95c005746f5be857b0423b339ddf1f069ace98f2"],
    "mini-00-nav-roles.html": [25053,"ddc1f51f0607313635dd7ed0e12ca0e55b5fe213e8053327054f0961b76a1798"],
    "mini-05-login.html": [15567,"51b429c9768dcfd17d8cb3486c32957a080b631b332c34c8268136e4f8cc16d0"],
    "mini-06-trace-scan.html": [15682,"bca976841479a982ef4b5152dd8b15ff96607f4943d2975c8e336703e16e92a9"],
    "mini-07-picking-weigh.html": [16769,"070947566d9db19100d794d731cc211759496abba5b7d91fd758fbb36a17efb0"],
    "mini-08-driver-tasks.html": [17408,"43c4701ef0fedeb47ff51fae3d73c8bbdb1cf5236df151d8faafd4f0f5b1540d"],
    "mini-09-proxy-order.html": [16753,"3a0815376d44652a73352f1c60c3bb03ea3215ab22fafc6bf41d4ec6e11bd6c9"],
    "mini-12-ai-entry.html": [15477,"caeb6e9653bf5853f444cce4823e9b73ec5182cd7139606f54f86a9bf770e638"],
    "mini-13-ai-confirm.html": [17770,"b904f3b4a77294d04a946e02683ba25799ea5a0929b8c3660afe39d2cc857655"],
    "mini-16-sign-reject.html": [15435,"6cc5ee0b6031e19a2d892f7138d9be20bc06804ac9ab602519d8a0574625b961"],
    "p1-wireframes.md": [39306,"7b1c766fcd346c7c19edb7db1e39254b032e61dacded4a586482d62fd2377e6c"],
    "tokens.css": [23931,"a9729632f8ecad54a545900bb975c98df87dc19bc520933e07830af4ea663bff"],
    "web-00-nav-dashboard.html": [29066,"b35743638beb387dd4b06b8195bf5c6174901b58ea8263a9a997796f9f355545"],
    "web-07-price-rules.html": [23703,"49cf921faf6cf341e4d28bb767bd6e230d43f84b8fa86132d9d19b9ff573c84a"],
    "web-08-proxy-order.html": [21856,"79d3427bfe45f7518bc721189cbfa0c05d9fad82cdf8c2531674225fa95a5db2"],
    "web-09-demand-board.html": [19943,"a40a4ce70f073676b99ed1c7945110ddf3fada22a40696d6430aaad32a96e22a"],
    "web-10-picking.html": [30231,"7afc3f105b16b540bebf346005da78846566639ae0a364d9aa9362a01c5fdb1e"],
    "web-11-route-delivery.html": [26766,"f0c278c829adedd2abd7a1123b32afba487c323240d9f81b525645ef878b19a4"],
    "web-12-stock-alert-count.html": [26493,"1308a5b99206f8be95edc3a7bf6354006ff9e4ff42a8180a9226ca8029de6ddb"],
    "web-18-ai-intake.html": [32067,"10c52b2225c2a0189a7d9f5366ac9a0c837475ba6c97dd48374f6c7262bdf72d"],
    "web-19-intake-stats.html": [26266,"620b40688f79797f0dcbb8d727dfb136185cb1e7432b89c6c571e59bfec8749d"],
    "web-20-module-switch.html": [25656,"6b5ebda988d0e43a2d1e00e078734f8ee618e066b97dbca06c8c1d2d9cfdf655"],
    "web-29-sales-dispatch.html": [28081,"abf3b6df28e5e13751117faf2170116be770af920eaa15e5f371189213ae7072"],
    "web-30-login.html": [17142,"d1bb1a88df6533421034e76eba62d7b3f79d123fbf64bed3dcd5a6ec5598f6f1"],
}
PAGE_MAP = (
    ["core","web-00","web-00-nav-dashboard.html","OA-019","v1 web-01 三区导航及跨区待办差分"],
    ["core","mini-00","mini-00-nav-roles.html","OA-020","v1 mini-01 角色分区导航差分"],
    ["core","web-20","web-20-module-switch.html","OA-011B","模块开关、权限影响与停用收尾"],
    ["core","web-29","web-29-sales-dispatch.html","OA-015-core + OA-019","基础手工销售、发运及签拒"],
    ["core","web-30","web-30-login.html","OA-011-core + OA-019","Web 员工登录与会话"],
    ["core","mini-05","mini-05-login.html","OA-011 + OA-020","移动员工登录与会话"],
    ["core","mini-06","mini-06-trace-scan.html","OA-014 + OA-020","独立扫码查批追溯"],
    ["core","mini-16","mini-16-sign-reject.html","OA-015-core + OA-020","基础签收与拒收凭据"],
    ["delivery","web-07","web-07-price-rules.html","OA-012A","客户分级与价格规则"],
    ["delivery","web-08","web-08-proxy-order.html","OA-015A","内部代客订单草稿与来源"],
    ["delivery","web-09","web-09-demand-board.html","OA-013A","已审批订单需求与采购缺口"],
    ["delivery","web-10","web-10-picking.html","OA-014A","拣货分拣、装箱及标签"],
    ["delivery","web-11","web-11-route-delivery.html","OA-015B","手工路线、装车与签拒待核"],
    ["delivery","web-12","web-12-stock-alert-count.html","OA-014B","库存告警、盘点与损耗"],
    ["delivery","mini-07","mini-07-picking-weigh.html","OA-014A + OA-020","临场分拣称重及装箱"],
    ["delivery","mini-08","mini-08-driver-tasks.html","OA-015B + OA-020","受派配送任务、装车与签拒"],
    ["delivery","mini-09","mini-09-proxy-order.html","OA-015A + OA-020","便携代客草稿"],
    ["smart","web-18","web-18-ai-intake.html","OA-015C + OA-019","AI 录单双入口与人工核对"],
    ["smart","web-19","web-19-intake-stats.html","OA-015C/015D + OA-019","录单统计与条件免费通道"],
    ["smart","mini-12","mini-12-ai-entry.html","OA-015C + OA-020","拍照/上传与粘贴录单入口"],
    ["smart","mini-13","mini-13-ai-confirm.html","OA-015C + OA-020","逐行人工核对与草稿确认"],
)
WIRE_MAP = (
    ["delivery","web-13","OA-213","询价、报价版本与比价复核台"],
    ["delivery","web-14","OA-215","周期订单模板与扩展定价规则"],
    ["delivery","web-15","OA-217","客户/供应商账期、对账快照与逾期预警"],
    ["delivery","web-16","OA-218","销售提成规则与销售费用分摊报表辅助"],
    ["delivery","web-17","OA-217 & OA-3xx","多维配送经营分析模板"],
    ["delivery","mini-10","OA-214 + OA-020","小程序多人盘点互斥分组与盲录复盘（375px）"],
    ["delivery","mini-11","OA-213","小程序业务员市场询价与采购紧急待办（375px）"],
    ["smart","web-21","OA-015A-smart","重复订单候选归并、历史复购与常购清单"],
    ["smart","web-22","OA-012B/015A-smart","品类截单、起订量/预约时段与信用政策审批"],
    ["smart","web-23","OA-014A/015B-smart","估重下单、分拣实重容差与退换补联动"],
    ["smart","web-24","OA-017B-smart","对账快照确认与逐行差异待办工作台"],
    ["smart","web-25","OA-012B/014-smart","多温区与库位兼容管理及分拣查批差分"],
    ["smart","web-26","OA-213-smart","供应商量化评分与样本/分母权重台账"],
    ["smart","web-27","OA-214/217/218-smart","单品/客户/线路实签毛利与周转损耗看板"],
    ["smart","web-28","OA-214A-smart","受权追溯码管理与食安合规台账导出"],
    ["smart","mini-14","OA-014A/015B-smart + OA-020","小程序现场估重/实重称量与差量回传（375px）"],
    ["smart","mini-15","OA-214A-smart + OA-020","小程序受权员工追溯扫码核验（375px）"],
)
FIELD_MARKERS = {
    "web-00-nav-dashboard.html": ["跨区待办工作台（三区投影）","制审过账分离","食安批次阻断","默认关闭"],
    "mini-00-nav-roles.html": ["375px","禁止前端伪造角色切换绕过鉴权","人工逐行确认前阻断生成草稿"],
    "web-07-price-rules.html": ["客户分级与价格规则台账","版本详情对比与复核裁定","待核"],
    "web-08-proxy-order.html": ["统一订单草稿池","系统按规则重算","严禁显示采购成本","未审核","只读引用"],
    "web-09-demand-board.html": ["原子需求","合格未锁","已审批","未确认","不产生"],
    "web-10-picking.html": ["拣货 / 分拣任务中心与装箱标签台账","实体设备打印严格分列","隔离"],
    "web-11-route-delivery.html": ["手工路线排线、装车进度与签拒待核工作台","签拒","在途"],
    "web-12-stock-alert-count.html": ["库存上下限告警、盘点任务与损耗差异台账","可售未锁","隔离"],
    "mini-05-login.html": ["员工登录与会话门禁","会话","权限"],
    "mini-06-trace-scan.html": ["独立扫码查批追溯","报告","隔离"],
    "mini-07-picking-weigh.html": ["临场分拣称重与标签装箱核对","净重","隔离"],
    "mini-08-driver-tasks.html": ["司机当日任务、装车扫描与签拒回单","签收","装车"],
    "mini-09-proxy-order.html": ["业务员便携代客录单简化草稿","草稿","价格"],
    "mini-16-sign-reject.html": ["基础签收与拒收凭据登记","拒收","隔离"],
    "web-20-module-switch.html": ["模块开关、权限影响预览与停用收尾管理","权限影响","关闭收尾"],
    "web-29-sales-dispatch.html": ["基础手工销售、仓出库发运与签拒确权台","FEFO","在途"],
    "web-30-login.html": ["桌面端内部员工认证与会话安全门禁","内部员工","会话"],
    "web-18-ai-intake.html": ["AI 录单工作台","原始订单采集双入口","人工"],
    "web-19-intake-stats.html": ["录单质量复盘与识别通道状态统计","免费额度门禁","分母"],
    "mini-12-ai-entry.html": ["AI 拍照/上传与粘贴文字入口","粘贴","草稿"],
    "mini-13-ai-confirm.html": ["AI 逐行快速人工确认","人工","草稿"],
}
V1_TARGETS = {
    "web-02-purchase-receipt.html", "web-03-batch-stock.html", "web-04-import-delivery.html",
    "web-05-finance-invoice.html", "web-06-project-ledger.html", "mini-01-home.html",
    "mini-02-receipt-photo.html", "mini-03-stockout-scan.html", "mini-04-project.html",
}
# These formerly missing pages are now real delivered originals, not exceptions.
PRIOR_FUTURE = {"web-10-picking.html", "web-11-route-delivery.html", "web-12-stock-alert-count.html"}
PLACEHOLDERS = {
    ("mini-00-nav-roles.html", 100, 11, "#boss"), ("mini-00-nav-roles.html", 102, 11, "#boss-dlv"),
    ("mini-00-nav-roles.html", 103, 11, "#boss-ai"), ("mini-00-nav-roles.html", 145, 11, "#fin"),
    ("mini-00-nav-roles.html", 147, 11, "#fin-trace"), ("mini-00-nav-roles.html", 192, 11, "#wh-pick"),
    ("mini-00-nav-roles.html", 195, 11, "#wh-trace"), ("mini-00-nav-roles.html", 243, 11, "#drv-route"),
    ("mini-00-nav-roles.html", 244, 11, "#drv-sign"), ("mini-00-nav-roles.html", 290, 11, "#sales-order"),
    ("mini-00-nav-roles.html", 291, 11, "#sales-ai"), ("mini-00-nav-roles.html", 336, 11, "#ai-capture"),
    ("mini-00-nav-roles.html", 337, 11, "#ai-confirm"),
    ("mini-08-driver-tasks.html", 191, 9, "#pod-form"),
}
VOID = set("br input link meta".split())
TAGS = set(
    "html head meta title link style body div strong aside span ul li a br header h1 label input select "
    "option main code section h2 table thead tr th tbody td script nav button tfoot pre textarea".split()
)
REF_ATTRS = {"href", "src", "srcset", "action", "formaction", "poster", "data", "xlink:href", "background", "ping", "cite"}
CSS_EXTERNAL = re.compile(r"(?i)url\s*\(|@import\b|https?://")
HTML_UNSUPPORTED_DECL = re.compile(r"(?i)<\?xml|<!\s*entity|<!\s*doctype[^>]+(?:system|public)")
MD_LINK = re.compile(r"!?\[[^\]\n]+\]\(([^()\s]+)\)")
WIRE_HEADING = re.compile(r"^### (\d+)\. `([^\x60]+)` (.+)$", re.MULTILINE)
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
    """Balanced fixed HTML dialect, no XML, browser or script execution."""
    def __init__(self, name, content):
        super().__init__(convert_charrefs=True)
        self.name = name
        self.refs = []
        self.ids = set()
        self.stack = []
        self.declarations = []
        self.scripts = 0
        self.handlers = 0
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
            if key.startswith("on"):
                self.handlers += 1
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
    # Keep all previously accepted source exceptions explicit and position-bound.
    # Later delivered pages must now exist and satisfy ordinary reference checks.
    rows = []
    counts = Counter()
    legacy_targets = set()
    placeholders_seen = set()
    prior_delivered_refs = 0
    delivered_all_refs = 0
    valid_fragments = 0
    total_refs = 0
    for name, document in sorted(documents.items()):
        need(sum(1 for tag, ref, _, _ in document.refs if tag == "link" and ref == "./tokens.css") == 1,
             f"missing/duplicate tokens link: {name}")
        for tag, ref, line, col in document.refs:
            total_refs += 1
            path, has_fragment, fragment = ref.partition("#")
            position = f"{line}:{col}"
            if ref.startswith("../design-v1/"):
                target = path.removeprefix("../design-v1/")
                need(tag == "a" and not has_fragment and target in V1_TARGETS,
                     f"unknown legacy reference: {name}:{position}")
                need(ordinary(design / "v1" / target), f"mapped v1 original missing: {target}")
                legacy_targets.add(target)
                rows.append((name, position, ref, "../v1/" + target, "legacy-v1-path"))
                counts["legacy-v1-path"] += 1
                continue
            if tag == "link":
                need(ref == "./tokens.css", f"unexpected stylesheet: {name}:{position}")
                continue
            need(tag == "a" and (not path or path.startswith("./")), f"unknown or external link: {name}:{position}")
            target = name if not path else path.removeprefix("./")
            need(target in documents and (path or has_fragment), f"unknown local page: {name}:{position}")
            if target in PRIOR_FUTURE and path:
                need(not has_fragment and ordinary(design / "v2" / target), f"previous future target missing/changed: {name}:{position}")
                delivered_all_refs += 1
                if name in PARTIAL_ORIGINALS:
                    prior_delivered_refs += 1
                    rows.append((name, position, ref, "./" + target, "prior-future-now-delivered"))
            if has_fragment:
                if fragment in documents[target].ids:
                    valid_fragments += 1
                else:
                    key = (name, line, col, ref)
                    need(not path and key in PLACEHOLDERS and key not in placeholders_seen,
                         f"unknown, changed or duplicate fragment: {name}:{position}")
                    placeholders_seen.add(key)
                    rows.append((name, position, ref, "NOT_IMPLEMENTED", "static-fragment"))
                    counts["static-fragment"] += 1
    need(legacy_targets == V1_TARGETS, "legacy target set changed")
    need(placeholders_seen == PLACEHOLDERS, "missing listed static fragment placeholders")
    need(dict(counts) == {"legacy-v1-path": 91, "static-fragment": 14}, "exception counts changed")
    need(prior_delivered_refs == 18 and delivered_all_refs == 43, "formerly future-page delivered reference counts changed")
    need(valid_fragments == 11 and total_refs == 370, "unexpected static reference occurrences")
    return rows, total_refs, valid_fragments, dict(counts), prior_delivered_refs, delivered_all_refs

def inspect_markdown(design, sources):
    counts = Counter()
    rows = []
    pages = {p[2] for p in PAGE_MAP}
    for name, doc in sorted(sources.items()):
        need(doc.startswith("# ") and not re.search(r"(?i)https?://", doc), f"external or invalid Markdown source: {name}")
        for n, line in enumerate(doc.splitlines(), 1):
            for match in MD_LINK.finditer(line):
                ref = match.group(1)
                target = ref.removeprefix("./")
                need(ref.startswith("./") and target in pages and ordinary(design / "v2" / target),
                     f"unknown/external Markdown target: {name}:{n}")
                counts[name] += 1
                rows.append((name, n, ref))
    need(dict(counts) == {"label-print-spec.md": 3, "p1-wireframes.md": 8}, "original Markdown link counts changed")
    need(all(name in sources["README.md"] for name in pages), "original readme misses delivered page name")
    headings = WIRE_HEADING.findall(sources["p1-wireframes.md"])
    expected = [(str(i), key, title) for i, (_, key, _, title) in enumerate(WIRE_MAP, 1)]
    need(headings == expected, "original low-fidelity headings or order changed")
    return rows

def section(text, name):
    start, end = f"<!-- {name}:start -->", f"<!-- {name}:end -->"
    need(text.count(start) == 1 and text.count(end) == 1 and text.index(start) < text.index(end),
         f"missing or duplicate section: {name}")
    return text.split(start, 1)[1].split(end, 1)[0].strip().splitlines()

def map_rows(prefix):
    return [
        "| 区 | 页键 | 原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |",
        "|---|---|---|---|---|---|---|",
        *[f"| {zone} | {key} | [{name}]({prefix}{name}) | {work} | {scope} | APPROVED_PROTOTYPE | NOT_IMPLEMENTED |"
          for zone, key, name, work, scope in PAGE_MAP],
    ]

def wire_rows(prefix):
    return [
        "| 区 | 页键 | 线框原件 | 工作包 | 生效范围 | 设计状态 | UI状态 |",
        "|---|---|---|---|---|---|---|",
        *[f"| {zone} | {key} | [p1-wireframes.md]({prefix}p1-wireframes.md) | {work} | {title} | APPROVED_WIREFRAME | NOT_IMPLEMENTED |"
          for zone, key, work, title in WIRE_MAP],
    ]

def reference_rows(exceptions):
    return [
        "| 原件 | 行:列（从1起） | 原相对引用 | 解释目标／状态 | 分类 |",
        "|---|---|---|---|---|",
        *[f"| `{name}` | {pos} | `{ref}` | `{target}` | {kind} |" for name, pos, ref, target, kind in exceptions],
    ]

def markdown_rows(refs):
    return [
        "| 原件 | 行（从1起） | 本地引用 |",
        "|---|---|---|",
        *[f"| `{name}` | {line} | `{ref}` |" for name, line, ref in refs],
    ]

def expected_manifest():
    return "".join(f"{digest}  {name}\n" for name, (_, digest) in sorted(ORIGINALS.items()))

def source_zip(path, originals, expected_members, zip_size, zip_sha, expanded, label):
    data = path.read_bytes()
    need(len(data) == zip_size and sha(data) == zip_sha, f"{label} ZIP provenance mismatch")
    with ZipFile(BytesIO(data)) as archive:
        items = archive.infolist()
        expected = {"design-v2/"} | {"design-v2/" + name for name in expected_members}
        need(len(items) == len(expected) and {i.filename for i in items} == expected, f"{label} ZIP paths/duplicates changed")
        need(sum(i.file_size for i in items) == expanded and archive.testzip() is None, f"{label} ZIP CRC/expanded size mismatch")
        for info in items:
            if info.filename == "design-v2/":
                need(info.is_dir() and info.file_size == 0, f"{label} ZIP directory mismatch")
            else:
                name = info.filename.removeprefix("design-v2/")
                need(not info.is_dir() and stat.S_ISREG(info.external_attr >> 16) and info.file_size == expected_members[name][0],
                     f"{label} ZIP member type/size mismatch: {name}")
                need(archive.read(info) == originals[name], f"{label} ZIP member bytes mismatch: {name}")
    print(f"PASS: {label} source ZIP {zip_size} bytes, SHA-256 {zip_sha}, CRC, {len(expected_members)} member bytes exact.")

def check(root, zip_path=None, partial_zip_path=None):
    design = root / "docs" / "design"
    d = design / "v2"
    need(all(x.is_dir() and not x.is_symlink() for x in (root / "docs", design, design / "v1", d)), "missing/unsafe design folders")
    old = design / "design-v1"
    need(not old.exists() and not old.is_symlink(), "do not create a fake original path")
    need(len(ORIGINALS) == 25 and len(PARTIAL_ORIGINALS) == 6 and sum(x[0] for x in PARTIAL_ORIGINALS.values()) == PARTIAL_EXPANDED and
         all(ORIGINALS.get(name) == value for name, value in PARTIAL_ORIGINALS.items()), "previously approved partial hashes changed")
    need({p.name for p in d.iterdir()} == set(ORIGINALS) | {MANIFEST, INTAKE}, "missing or extra v2 file")
    need(safe_text(d / MANIFEST) == expected_manifest(), "approved manifest mismatch")
    originals = {}
    documents = {}
    markdown = {}
    for name, (length, digest) in ORIGINALS.items():
        path = d / name
        need(ordinary(path), f"missing/unsafe original: {name}")
        content = path.read_bytes()
        need(len(content) == length and sha(content) == digest, f"approved original bytes changed: {name}")
        originals[name] = content
        text = content.decode("utf-8")
        if name == "tokens.css":
            need(not CSS_EXTERNAL.search(text), "external CSS resource")
        elif name.endswith(".md"):
            markdown[name] = text
        else:
            need(name.endswith(".html") and "[示例]" in text and all(bit in text for bit in FIELD_MARKERS[name]),
                 f"demo/field mapping marker missing: {name}")
            documents[name] = Document(name, text)
    need(sum(map(len, originals.values())) == ZIP_EXPANDED, "expanded byte count mismatch")
    need({p[2] for p in PAGE_MAP} == set(documents) and len(documents) == 21 and len(PAGE_MAP) == 21 and
         Counter(p[0] for p in PAGE_MAP) == {"core": 8, "delivery": 9, "smart": 4}, "high-fidelity page set or owner mismatch")
    need(len(WIRE_MAP) == 17 and len({p[1] for p in WIRE_MAP}) == 17 and
         Counter(p[0] for p in WIRE_MAP) == {"delivery": 7, "smart": 10} and
         not ({p[1] for p in WIRE_MAP} & {p[1] for p in PAGE_MAP}), "wireframe scope or count mismatch")
    need(set(markdown) == {"README.md", "label-print-spec.md", "p1-wireframes.md"}, "original Markdown inventory changed")
    need(ordinary(design / "v1" / "tokens.css") and (design / "v1" / "tokens.css").read_bytes() == originals["tokens.css"],
         "v2 tokens must match unchanged v1 tokens")
    need(sum(doc.scripts for doc in documents.values()) == 11 and sum(doc.handlers for doc in documents.values()) == 25,
         "unexpected inline-script/handler count")
    exceptions, refs, valid_fragments, counts, prior_refs, delivered_refs = inspect_refs(design, documents)
    md_refs = inspect_markdown(design, markdown)
    intake = safe_text(d / INTAKE)
    readme = safe_text(design / "README.md")
    for name, doc, prefix in (("INTAKE", intake, ""), ("README", readme, "v2/")):
        need("APPROVED_PROTOTYPE" in doc and "APPROVED_WIREFRAME" in doc and "NOT_IMPLEMENTED" in doc and "设计未实现" in doc,
             f"full design scope status missing: {name}")
        need(section(doc, "v2-page-map") == map_rows(prefix), f"prototype map mismatch: {name}")
        need(section(doc, "v2-wire-map") == wire_rows(prefix), f"wireframe map mismatch: {name}")
    need(f"ZIP SHA-256: `{ZIP_SHA}`" in intake and "ZIP 字节数: 182500" in intake and "展开字节数: 560481" in intake and
         f"早期 partial ZIP SHA-256: `{PARTIAL_ZIP_SHA}`" in intake and "早期 ZIP 字节数: 40858" in intake and
         "早期展开字节数: 143552" in intake, "full/partial ZIP provenance record missing")
    need(section(intake, "v2-reference-exceptions") == reference_rows(exceptions), "reference/previous-future ledger mismatch")
    need(section(intake, "v2-markdown-links") == markdown_rows(md_refs), "original Markdown link ledger mismatch")
    if zip_path is not None:
        source_zip(zip_path, originals, ORIGINALS, ZIP_SIZE, ZIP_SHA, ZIP_EXPANDED, "full")
    if partial_zip_path is not None:
        source_zip(partial_zip_path, originals, PARTIAL_ORIGINALS, PARTIAL_ZIP_SIZE, PARTIAL_ZIP_SHA, PARTIAL_EXPANDED, "partial")
    print("PASS: 25 immutable v2 originals, 560481 bytes; prior 6 partial originals exact; v1 tokens exact.")
    print("PASS: 21 APPROVED_PROTOTYPE pages (8/9/4) + 17 APPROVED_WIREFRAME pages (7/10), all UI NOT_IMPLEMENTED.")
    print(f"PASS: {refs} HTML references, {valid_fragments} valid fragments, documented exceptions {counts}; {prior_refs} prior future references now delivered ({delivered_refs} total).")
    print(f"PASS: 3 original Markdown files with {len(md_refs)} real internal links; 21 stylesheet links; 11 inline scripts/25 handlers observed without execution.")
    print("NOT RUN: unresolved legacy paths and placeholder anchors are not functioning links; no HTML/JS, UI, screenshot, device or visual acceptance.")

def replace_text(path, before, after):
    text = safe_text(path)
    need(before in text, f"negative setup missing: {path.name}")
    path.write_text(text.replace(before, after, 1), encoding="utf-8")

def alter_source_and_manifest(root, filename="tokens.css"):
    design = root / "docs" / "design" / "v2"
    p = design / filename
    previous = sha(p.read_bytes())
    changed = p.read_bytes() + b"\nchanged\n"
    p.write_bytes(changed)
    replace_text(design / MANIFEST, previous, sha(changed))

def self_test(root):
    """Negative cases run against disposable copies; all must exit nonzero."""
    script = Path(__file__).resolve()
    cases = (
        ("changed source", lambda p: (p / "docs/design/v2/tokens.css").write_bytes(b"/* changed */")),
        ("changed source and rewritten manifest", alter_source_and_manifest),
        ("changed manifest", lambda p: (p / "docs/design/v2/sources.sha256").write_text("bad\n", encoding="utf-8")),
        ("extra non-approved page", lambda p: (p / "docs/design/v2/web-99-invented.html").write_text("invented", encoding="utf-8")),
        ("missing previously approved page", lambda p: (p / "docs/design/v2/web-07-price-rules.html").unlink()),
        ("missing actual v1 target", lambda p: (p / "docs/design/v1/web-02-purchase-receipt.html").unlink()),
        ("changed page mapping", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "OA-013A | 已审批订单", "OA-999 | 已审批订单")),
        ("changed prototype status", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "APPROVED_PROTOTYPE | NOT_IMPLEMENTED", "APPROVED_WIREFRAME | NOT_IMPLEMENTED")),
        ("false UI implemented status", lambda p: replace_text(p / "docs/design/README.md", "APPROVED_PROTOTYPE | NOT_IMPLEMENTED", "APPROVED_PROTOTYPE | IMPLEMENTED")),
        ("changed wireframe status", lambda p: replace_text(p / "docs/design/README.md", "APPROVED_WIREFRAME | NOT_IMPLEMENTED", "APPROVED_PROTOTYPE | NOT_IMPLEMENTED")),
        ("changed reference position", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "| 100:11 | `#boss`", "| 100:12 | `#boss`")),
        ("fake legacy directory", lambda p: (p / "docs/design/design-v1").mkdir()),
        ("missing now-delivered prior future page", lambda p: (p / "docs/design/v2/web-10-picking.html").unlink()),
        ("changed original readme", lambda p: alter_source_and_manifest(p, "README.md")),
        ("changed original label spec", lambda p: alter_source_and_manifest(p, "label-print-spec.md")),
        ("changed original wireframes", lambda p: alter_source_and_manifest(p, "p1-wireframes.md")),
        ("missing original readme", lambda p: (p / "docs/design/v2/README.md").unlink()),
        ("missing original label spec", lambda p: (p / "docs/design/v2/label-print-spec.md").unlink()),
        ("missing original wireframes", lambda p: (p / "docs/design/v2/p1-wireframes.md").unlink()),
        ("invented low-fidelity HTML", lambda p: (p / "docs/design/v2/web-13-invented.html").write_text("invented", encoding="utf-8")),
        ("changed new placeholder position", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "| 191:9 | `#pod-form`", "| 191:10 | `#pod-form`")),
        ("changed prior future target ledger", lambda p: replace_text(p / "docs/design/v2/INTAKE.md", "prior-future-now-delivered", "future-page")),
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
    # Wrong source package is tested as a real CLI nonzero, without real data.
    with tempfile.TemporaryDirectory(prefix="xph-design-v2-zip-negative-") as tmp:
        bad = Path(tmp) / "wrong.zip"
        with ZipFile(bad, "w") as z:
            z.writestr("invented.txt", b"not an approved package")
        for arg in ("--source-zip", "--partial-source-zip"):
            result = subprocess.run([sys.executable, str(script), "--root", str(root), arg, str(bad)],
                                    text=True, capture_output=True, timeout=15, check=False)
            need(result.returncode != 0 and "provenance mismatch" in result.stdout, "wrong package accepted")
            print(f"PASS negative: wrong package {arg} (exit {result.returncode})")
    # Also exercise reference validators in isolation; full hash checking properly
    # rejects source tampering before parsing.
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
        ("unknown new mini placeholder", "mini-08-driver-tasks.html", 'href="#pod-form"', 'href="#unknown"'),
        ("unknown legacy target", "web-00-nav-dashboard.html", 'href="../design-v1/web-02-purchase-receipt.html"', 'href="../design-v1/invented.html"'),
        ("duplicated real id", "web-00-nav-dashboard.html", 'id="toggleHidden"', 'id="smart-intake-todo"'),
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
    removed = {key: Document(key, val) for key, val in docs.items() if key != "web-10-picking.html"}
    try:
        inspect_refs(design, removed)
    except GateFailure:
        print("PASS negative reference: previously future real target removed")
    else:
        raise GateFailure("missing delivered target accepted")
    markdown = {name: safe_text(design / "v2" / name) for name in ORIGINALS if name.endswith(".md")}
    md_mutations = (
        ("external Markdown target", "label-print-spec.md", "(./web-10-picking.html)", "(https://example.invalid/)"),
        ("missing Markdown target", "p1-wireframes.md", "(./web-12-stock-alert-count.html)", "(./invented.html)"),
        ("wireframe heading altered", "p1-wireframes.md", "### 1. `web-13`", "### 1. `web-99`"),
    )
    for name, file, before, after in md_mutations:
        changed = dict(markdown)
        need(before in changed[file], f"negative setup missing: {name}")
        changed[file] = changed[file].replace(before, after, 1)
        try:
            inspect_markdown(design, changed)
        except GateFailure:
            print(f"PASS negative reference: {name}")
        else:
            raise GateFailure(f"negative Markdown reference accepted: {name}")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--source-zip", type=Path, help="Optional full approved source ZIP for independent byte comparison.")
    parser.add_argument("--partial-source-zip", type=Path, help="Optional previous approved partial ZIP for subset comparison.")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    try:
        check(args.root, args.source_zip, args.partial_source_zip)
        if args.self_test:
            self_test(args.root)
    except (GateFailure, OSError, UnicodeError, ValueError, TimeoutError) as error:
        print(f"FAIL: {error}")
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
