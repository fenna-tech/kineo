#!/usr/bin/env python3
"""Tier 0 (0-token) deterministic static linter for AI-slop tells & Claude Artifact compatibility.

Usage:
  python3 slop_artifact_lint.py <file_or_dir>
  python3 slop_artifact_lint.py <file_or_dir> --artifact
  python3 slop_artifact_lint.py <file_or_dir> --artifact --allow-brand-purple --json

Exit codes:
  0 = No P0 failures
  1 = One or more P0 failures (blocks delivery)
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from typing import List

SCAN_EXTS = {".tsx", ".jsx", ".ts", ".js", ".html", ".css", ".vue", ".svelte"}
SKIP_DIRS = {"node_modules", ".next", "dist", "build", ".git", ".turbo", ".cache"}

BANNED_PURPLE_RE = re.compile(
    r"\b(?:bg|text|from|via|to|border|ring|shadow|fill|stroke)-(?:indigo|purple|violet)-(?:[1-9]00|950|50)\b"
)
EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001F64F"
    "\U0001F680-\U0001F6FF"
    "\U0001F900-\U0001F9FF"
    "\U0001FA70-\U0001FAFF"
    "\U00002700-\U000027BF"
    "]+"
)
INVENTED_PROOF_RE = re.compile(
    r"\b(?:lorem ipsum|acme corp|sarah jenkins|john doe|jane doe|trusted by 10,000\+|99\.99% uptime)\b",
    re.IGNORECASE,
)
HARDCODED_HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
LOW_CONTRAST_TAILWIND_RE = re.compile(r"\btext-(?:gray|slate|zinc|neutral|stone)-(?:200|300|400)\b")
NEXT_SERVER_IMPORT_RE = re.compile(
    r"""(?:from\s+['"]next/[^'"]+['"]|['"]use server['"]|from\s+['"](?:fs|path|child_process|node:[^'"]+)['"])"""
)
LOCAL_ASSET_SRC_RE = re.compile(r"""\bsrc\s*=\s*['"](?:/|\./|\.\./)[^'"]+\.(?:png|jpg|jpeg|webp|gif|svg|avif)['"]""")
IMG_NO_ALT_RE = re.compile(r"<img\b(?![^>]*\balt=)[^>]*>", re.IGNORECASE)
CLICKABLE_DIV_RE = re.compile(r"<div\b[^>]*\bonClick\s*=(?![^>]*\brole=)[^>]*>", re.IGNORECASE)


def collect_files(target: str) -> List[str]:
    if os.path.isfile(target):
        return [target]
    found: List[str] = []
    for root, dirs, files in os.walk(target):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fname in sorted(files):
            if os.path.splitext(fname)[1].lower() in SCAN_EXTS:
                found.append(os.path.join(root, fname))
    return found


def lint_file(path: str, artifact_mode: bool, allow_brand_purple: bool) -> List[dict]:
    findings: List[dict] = []
    ext = os.path.splitext(path)[1].lower()
    is_css = ext == ".css"
    is_markup = ext in {".tsx", ".jsx", ".html", ".vue", ".svelte"}

    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            lines = f.readlines()
    except OSError as exc:
        return [{"severity": "P0", "rule": "IO_ERROR", "file": path, "line": 0, "message": str(exc)}]

    in_root_block = False
    for lineno, raw_line in enumerate(lines, start=1):
        line = raw_line.rstrip("\n")
        has_override = "OVERRIDE:" in line

        if ":root" in line or "@theme" in line:
            in_root_block = True
        if in_root_block and "}" in line:
            in_root_block = False

        # 1. Banned indigo/purple/violet slop palette
        if not allow_brand_purple and not has_override:
            m = BANNED_PURPLE_RE.search(line)
            if m:
                findings.append(
                    {
                        "severity": "P0",
                        "rule": "SLOP_PURPLE_DEFAULT",
                        "file": path,
                        "line": lineno,
                        "message": f"Unapproved purple/indigo utility `{m.group(0)}`. Use semantic tokens from DESIGN.md or document `/* OVERRIDE: ... [brand: ...] */`.",
                    }
                )

        # 2. Emoji icons in UI markup
        if is_markup and not has_override:
            m = EMOJI_RE.search(line)
            if m:
                findings.append(
                    {
                        "severity": "HIGH",
                        "rule": "SLOP_EMOJI_ICON",
                        "file": path,
                        "line": lineno,
                        "message": f"Emoji `{m.group(0)}` in UI markup. Replace with Lucide/SVG icon.",
                    }
                )

        # 3. Invented proof / placeholder copy
        m = INVENTED_PROOF_RE.search(line)
        if m and not has_override:
            findings.append(
                {
                    "severity": "P0",
                    "rule": "SLOP_INVENTED_PROOF",
                    "file": path,
                    "line": lineno,
                    "message": f"Generic/invented placeholder `{m.group(0)}`. Use real product copy or omit (`NO-PROOF`).",
                }
            )

        # 4. Hardcoded hex inside component JSX/TSX outside token definitions
        if is_markup and not is_css and not in_root_block and not has_override:
            if "--" not in line and HARDCODED_HEX_RE.search(line):
                # Ignore SVG data URLs or explicit token definition maps
                if "data:image" not in line and "TOKENS" not in line:
                    m = HARDCODED_HEX_RE.search(line)
                    findings.append(
                        {
                            "severity": "MEDIUM",
                            "rule": "TOKEN_DRIFT_HEX",
                            "file": path,
                            "line": lineno,
                            "message": f"Hardcoded hex `{m.group(0)}` in markup. Bind to a semantic CSS variable from DESIGN.md.",
                        }
                    )

        # 5. Low-contrast Tailwind gray text warning
        if is_markup and LOW_CONTRAST_TAILWIND_RE.search(line) and not has_override:
            m = LOW_CONTRAST_TAILWIND_RE.search(line)
            findings.append(
                {
                    "severity": "MEDIUM",
                    "rule": "CONTRAST_CHECK_NEEDED",
                    "file": path,
                    "line": lineno,
                    "message": f"`{m.group(0)}` often fails WCAG AA on light surfaces. Verify with contrast_check.py or use `--color-text-secondary`.",
                }
            )

        # 6. Basic static a11y checks
        if is_markup:
            if IMG_NO_ALT_RE.search(line):
                findings.append(
                    {
                        "severity": "HIGH",
                        "rule": "A11Y_MISSING_ALT",
                        "file": path,
                        "line": lineno,
                        "message": "`<img>` missing `alt` attribute (use descriptive text or `alt=\"\"` for decorative images).",
                    }
                )
            if CLICKABLE_DIV_RE.search(line):
                findings.append(
                    {
                        "severity": "HIGH",
                        "rule": "A11Y_CLICKABLE_DIV",
                        "file": path,
                        "line": lineno,
                        "message": "Clickable `<div>` without semantic `<button>` or ARIA `role`/keyboard handler.",
                    }
                )

        # 7. Claude Artifact compatibility checks
        if artifact_mode:
            m_next = NEXT_SERVER_IMPORT_RE.search(line)
            if m_next:
                findings.append(
                    {
                        "severity": "P0",
                        "rule": "ARTIFACT_FORBIDDEN_IMPORT",
                        "file": path,
                        "line": lineno,
                        "message": f"Incompatible import/directive `{m_next.group(0)}` for Claude Artifact runtime.",
                    }
                )
            m_src = LOCAL_ASSET_SRC_RE.search(line)
            if m_src:
                findings.append(
                    {
                        "severity": "P0",
                        "rule": "ARTIFACT_LOCAL_ASSET",
                        "file": path,
                        "line": lineno,
                        "message": f"Unbundled local asset `{m_src.group(0)}` will break in Claude Artifacts. Inline SVG or data URI instead.",
                    }
                )

    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description="Tier 0 static AI-slop & Claude Artifact compatibility linter.")
    parser.add_argument("target", help="File or directory to scan")
    parser.add_argument("--artifact", action="store_true", help="Enable Claude Artifact runtime compatibility checks")
    parser.add_argument("--allow-brand-purple", action="store_true", help="Allow purple/indigo when part of verified brand")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    files = collect_files(args.target)
    all_findings: List[dict] = []
    for fpath in files:
        all_findings.extend(lint_file(fpath, args.artifact, args.allow_brand_purple))

    p0_count = sum(1 for f in all_findings if f["severity"] == "P0")
    high_count = sum(1 for f in all_findings if f["severity"] == "HIGH")
    med_count = sum(1 for f in all_findings if f["severity"] == "MEDIUM")
    blocked = p0_count > 0 or (p0_count + high_count) >= 3

    summary = {
        "files_scanned": len(files),
        "p0": p0_count,
        "high": high_count,
        "medium": med_count,
        "status": "FAIL" if blocked else "PASS",
        "findings": all_findings,
    }

    if args.json:
        print(json.dumps(summary, indent=2))
    else:
        print(
            f"Tier 0 Lint: {summary['status']} | Scanned {len(files)} file(s) | "
            f"P0: {p0_count}, HIGH: {high_count}, MEDIUM: {med_count}"
        )
        for item in all_findings:
            print(f"  [{item['severity']:<6}] {item['file']}:{item['line']} ({item['rule']}) {item['message']}")

    return 1 if blocked else 0


if __name__ == "__main__":
    sys.exit(main())
