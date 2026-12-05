# Design Agent Stack Orchestrator (`~/.agentic-stack`)

Use this multi-layer pipeline whenever ideating, researching, designing, restyling, or building web UIs, apps, or Claude Artifacts. All temporary planning and exploration files live inside `.design-staging/` so the repo stays spotless after finalization.

## Full Pipeline Routing

```text
Layer 0    : recon-scout          (Haiku, read-only)   ──► .design-staging/RECON.md      [existing repos]
Layer 0.5  : ideation-interviewer (Sonnet, iterative)  ──► .design-staging/BRIEF.md      [asks user until clear]
Layer 0.75 : design-researcher    (Sonnet, MCP R&D)    ──► .design-staging/RESEARCH.md   [Mobbin + Firecrawl]
Layer 1    : design-director      (Opus, high craft)   ──► DESIGN.md OR .design-staging/concepts/DESIGN.concept-*.md
Layer 1.5  : concept-explorer     (Sonnet, parallel)   ──► .design-staging/concepts/concept-*.jsx/.html [compare mode]
             └─ User picks winner ──► cleanup_design_staging.py . --select <winner> (promotes DESIGN.md, removes rejected concepts)
Layer 2    : ui-architect         (Sonnet, translator) ──► .design-staging/UI_SPEC.md    [multi-view / complex UI]
Layer 3    : shell-builder        (Sonnet)             ──► Shell / Hero / Complex UI / Artifacts
             leaf-builder         (Haiku, parallel)    ──► Spec-locked LEAF components
Layer 4    : Tier 0 script        (0 tokens)           ──► slop_artifact_lint.py + contrast_check.py
             contract-checker     (Haiku, Tier 1)      ──► Spec, states, a11y static compliance
             visual-auditor       (Sonnet, Tier 2)     ──► Screenshot & better-interface craft gate
Fixes      : patch-fixer          (Haiku, Edit-only)   ──► Surgical line-level audit fixes
Finalize   : cleanup script       (0 tokens)           ──► cleanup_design_staging.py . --finalize
```

## Ideation & R&D Protocol (Preventing Repetitive Designs)

1. **Always start with `ideation-interviewer`** on new designs or major redesigns (unless the user explicitly supplied a complete spec and asked to skip discovery).
   - If `ideation-interviewer` returns `STATUS: NEEDS_USER_INPUT`, relay its numbered questions directly to the user, then resume `ideation-interviewer` with their answers until it returns `STATUS: BRIEF_READY` and writes `.design-staging/BRIEF.md`.
2. **Run `design-researcher` immediately after `BRIEF.md` is ready**:
   - Uses **Mobbin MCP** for real shipped screens/flows/sections and **Firecrawl MCP** for live competitor/inspiration sites, domain copy, and style patterns.
   - Outputs `.design-staging/RESEARCH.md` with an Adopt / Adapt / Avoid matrix.

## Multi-Concept Comparison & Automatic Cleanup Protocol

When `BRIEF.md` sets `compare-concepts` (or the user asks to explore multiple directions):

1. `design-director` writes 2–3 contrasting concept specs to `.design-staging/concepts/DESIGN.concept-a.md`, `DESIGN.concept-b.md` (optionally `concept-c`).
2. Spawn `concept-explorer` subagents **in parallel** (one per concept) to build standalone, Claude Artifact–compatible preview files inside `.design-staging/concepts/`. Never touch `src/` during concept exploration.
3. Present the comparison artifacts and tradeoffs clearly to the user.
4. Once the user picks a winning direction (or a hybrid, which `design-director` merges first), immediately run:
   ```bash
   python3 .claude/design-stack-scripts/cleanup_design_staging.py . --select <concept-id>
   ```
   This promotes the winning spec to root `DESIGN.md` and deletes all unneeded concept artifacts and rejected specs.
5. After final production implementation passes Layer 4 QA, run:
   ```bash
   python3 .claude/design-stack-scripts/cleanup_design_staging.py . --finalize
   ```
   This removes `.design-staging/` (`RECON.md`, `BRIEF.md`, `RESEARCH.md`, `UI_SPEC.md`, staging artifacts) cleanly while keeping `DESIGN.md` as living documentation (add `--purge-design-md` to remove `DESIGN.md` as well).

## Complexity Gate & Token Rules

- **Single-view Claude Artifact / simple landing page**: Skip `recon-scout` (if greenfield) and skip `ui-architect` (Layer 2).
- **Multi-view app / dashboard / component library**: Run Layer 2 (`ui-architect`) and fan out `leaf-builder` (Haiku) in parallel.
- **Deterministic Color Math**: Never eyeball hex codes; always run `color_extract.py` + `contrast_check.py`.
- **Zero-Token Gate First**: Run `slop_artifact_lint.py <path> [--artifact]` before invoking `visual-auditor`.
- **Cheap Revisions**: Route concrete `file:line` fixes to `patch-fixer` (Haiku).
