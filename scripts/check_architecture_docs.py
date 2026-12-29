#!/usr/bin/env python3
"""Static architecture-document gate. No business runtime or production data."""
import argparse
import pathlib
import re
import sys

EXPECTED = {
    "docs/README.md",
    "docs/01-architecture.md",
    "docs/02-data-model.md",
    "docs/03-workflows.md",
    "docs/04-security-operations.md",
    "docs/05-delivery-acceptance.md",
    "docs/06-muse-handoff.md",
    "docs/design/README.md",
}
REQUIRED_TEXT = {
    "docs/README.md": ("唯一事实", "无真实资金", "[示例]"),
    "docs/01-architecture.md": ("Fastify", "SQLite", "Prisma", "PG"),
    "docs/02-data-model.md": ("project_id", "price_e4", "qty_e3", "BigInt"),
    "docs/03-workflows.md": ("FEFO", "观麦", "隔离", "红冲"),
    "docs/04-security-operations.md": ("老板", "财务", "行政", "仓库", "采购", "业务员", "[示例]", "备份"),
    "docs/05-delivery-acceptance.md": ("CI 全绿", "只读审查 PASS", "独立测试实跑 PASS", "[示例]", "OA-000", "OA-021"),
    "docs/06-muse-handoff.md": ("[示例]", "脱敏", "docs/design/"),
    "docs/design/README.md": ("Muse", "批准"),
}
# A heuristic, not proof that files contain no sensitive data. The independent
# reviewer must also read all documents. No token values are printed.
SECRET_PATTERNS = (
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----"),
    re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16})\b"),
    re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b"),
    re.compile(r"(?im)^\s*(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*[\"']?[A-Za-z0-9+/=_-]{16,}"),
)
LINK_PATTERN = re.compile(r"!?\[[^\]\n]+\]\(([^()\s]+)\)")

def check(root):
    errors = []
    root = root.resolve()
    docs_dir = root / "docs"
    actual = {x.relative_to(root).as_posix() for x in docs_dir.rglob("*.md") if x.is_file()}
    for filename in sorted(EXPECTED - actual):
        errors.append(f"missing required document: {filename}")
    link_count = 0
    external = 0
    for filename in sorted(actual):
        file = root / filename
        if file.is_symlink() or not file.resolve().is_relative_to(root):
            errors.append(f"unsafe document path: {filename}")
            continue
        try:
            document = file.read_text(encoding="utf-8")
        except (UnicodeError, OSError):
            errors.append(f"unreadable UTF-8 document: {filename}")
            continue
        if not document.startswith("# ") or "\x00" in document:
            errors.append(f"invalid document heading/text: {filename}")
        for term in REQUIRED_TEXT.get(filename, ()):
            if term not in document:
                errors.append(f"missing required architecture contract in {filename}: {term}")
        if any(pattern.search(document) for pattern in SECRET_PATTERNS):
            errors.append(f"possible credential in {filename} (value suppressed)")
        links = set(LINK_PATTERN.findall(document))
        if filename == "docs/README.md":
            required_links = {name.removeprefix("docs/") for name in EXPECTED if name != filename}
            for item in sorted(required_links - links):
                errors.append(f"docs/README.md is missing required link: {item}")
        for target in sorted(links):
            if target.startswith(("https://", "http://", "mailto:", "#")):
                external += 1
                continue
            if ":" in target or target.startswith(("/", "\\")):
                errors.append(f"non-relative link in {filename}: {target}")
                continue
            destination = (file.parent / target.split("#", 1)[0]).resolve()
            link_count += 1
            if not destination.is_relative_to(root) or not destination.exists():
                errors.append(f"missing or unsafe relative link in {filename}: {target}")
    return errors, len(actual), link_count, external

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=pathlib.Path, default=pathlib.Path("."))
    args = parser.parse_args()
    errors, count, links, external = check(args.root)
    if errors:
        for error in errors:
            print("ERROR:", error, file=sys.stderr)
        return 1
    print(f"PASS: {count} UTF-8 Markdown documents; {links} relative links; {external} external/fragment links not fetched.")
    print("PASS: required architecture contracts and example markers present; credential heuristic clean.")
    print("NOT RUN: business runtime, role login, device, financial or backup E2E. This is docs-only.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
