#!/usr/bin/env python3
"""Safely promote a winning design concept and/or clean up temporary planning & exploration artifacts.

Strictly allowlisted to `.design-staging/` and known planning markdown files — never deletes
application source code.

Usage:
  # 1. Promote winning concept (`concept-b`) to DESIGN.md and remove all concept previews/specs:
  python3 ~/.agentic-stack/scripts/cleanup_design_staging.py /path/to/project --select concept-b

  # 2. After final production build passes QA, remove all temporary planning & staging files
  #    (keeps root DESIGN.md as living docs by default):
  python3 ~/.agentic-stack/scripts/cleanup_design_staging.py /path/to/project --finalize

  # 3. Remove EVERYTHING including root DESIGN.md:
  python3 ~/.agentic-stack/scripts/cleanup_design_staging.py /path/to/project --finalize --purge-design-md

  # Preview without deleting anything:
  python3 ~/.agentic-stack/scripts/cleanup_design_staging.py /path/to/project --finalize --dry-run
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from typing import List

EPHEMERAL_ROOT_FILES = [
    "RECON.md",
    "BRIEF.md",
    "RESEARCH.md",
    "UI_SPEC.md",
]


def safe_remove(path: str, dry_run: bool, actions: List[str]) -> None:
    if not os.path.lexists(path):
        return
    kind = "dir" if os.path.isdir(path) and not os.path.islink(path) else "file"
    prefix = "[DRY-RUN] would remove" if dry_run else "removed"
    actions.append(f"{prefix} ({kind}): {path}")
    if dry_run:
        return
    if kind == "dir":
        shutil.rmtree(path)
    else:
        os.remove(path)


def promote_concept(project_dir: str, concept_id: str, dry_run: bool, actions: List[str]) -> int:
    staging_dir = os.path.join(project_dir, ".design-staging")
    concepts_dir = os.path.join(staging_dir, "concepts")

    # Normalize concept_id (accept "concept-b" or "b")
    normalized = concept_id.strip().lower()
    candidates = [
        os.path.join(concepts_dir, f"DESIGN.{normalized}.md"),
        os.path.join(concepts_dir, f"DESIGN.concept-{normalized}.md"),
        os.path.join(concepts_dir, normalized, "DESIGN.md"),
        os.path.join(concepts_dir, f"concept-{normalized}", "DESIGN.md"),
    ]
    winner_spec = next((p for p in candidates if os.path.isfile(p)), None)
    if not winner_spec:
        print(
            f"Error: could not find winning concept spec for '{concept_id}' in {concepts_dir}.\n"
            f"Checked:\n  - " + "\n  - ".join(candidates),
            file=sys.stderr,
        )
        return 1

    dest_design = os.path.join(project_dir, "DESIGN.md")
    prefix = "[DRY-RUN] would promote" if dry_run else "promoted"
    actions.append(f"{prefix}: {winner_spec} -> {dest_design}")
    if not dry_run:
        shutil.copy2(winner_spec, dest_design)

    # Remove all concept preview artifacts and rejected concept specs
    safe_remove(concepts_dir, dry_run, actions)
    return 0


def finalize_cleanup(project_dir: str, purge_design_md: bool, dry_run: bool, actions: List[str]) -> int:
    staging_dir = os.path.join(project_dir, ".design-staging")
    safe_remove(staging_dir, dry_run, actions)

    for fname in EPHEMERAL_ROOT_FILES:
        safe_remove(os.path.join(project_dir, fname), dry_run, actions)

    if purge_design_md:
        safe_remove(os.path.join(project_dir, "DESIGN.md"), dry_run, actions)
    else:
        design_path = os.path.join(project_dir, "DESIGN.md")
        if os.path.isfile(design_path):
            actions.append(f"kept living design spec: {design_path} (pass --purge-design-md to remove)")

    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Promote winning concept spec and/or clean up temporary design planning & concept artifacts."
    )
    parser.add_argument("project_dir", help="Target project root directory")
    parser.add_argument(
        "--select",
        metavar="CONCEPT_ID",
        help="Promote winning concept spec (e.g., concept-b) to DESIGN.md and delete .design-staging/concepts/",
    )
    parser.add_argument(
        "--finalize",
        action="store_true",
        help="Remove .design-staging/ and ephemeral planning files (RECON/BRIEF/RESEARCH/UI_SPEC.md)",
    )
    parser.add_argument(
        "--purge-design-md",
        action="store_true",
        help="Also remove root DESIGN.md during --finalize",
    )
    parser.add_argument("--dry-run", action="store_true", help="Print actions without modifying files")
    args = parser.parse_args()

    if not args.select and not args.finalize:
        parser.print_help()
        return 2

    project_dir = os.path.abspath(args.project_dir)
    if not os.path.isdir(project_dir):
        print(f"Error: project directory not found: {project_dir}", file=sys.stderr)
        return 1

    actions: List[str] = []
    rc = 0
    if args.select:
        rc = promote_concept(project_dir, args.select, args.dry_run, actions)
        if rc != 0:
            return rc

    if args.finalize:
        rc = finalize_cleanup(project_dir, args.purge_design_md, args.dry_run, actions)

    if not actions:
        print("Nothing to clean up.")
    else:
        for line in actions:
            print(f"  {line}")
    return rc


if __name__ == "__main__":
    sys.exit(main())
