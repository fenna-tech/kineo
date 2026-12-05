# RESEARCH.md — Real-World UI/UX R&D Synthesis

## 1. Research Coverage

- **Mobbin MCP**: `[Used — N screens/flows analyzed | MCP_UNAVAILABLE: mobbin]`
- **Firecrawl MCP**: `[Used — N live URLs scraped | MCP_UNAVAILABLE: firecrawl]`
- **Benchmark Products Inspected**: `<Exact app names & URLs actually retrieved>`

## 2. Mobbin Shipped UX & IA Patterns

- **Navigation & Shell Pattern**: `<Observed sidebar/topbar/tabbar conventions & mobile collapse>`
- **Primary Flow & Action Hierarchy**: `<How industry leaders structure the main task & primary CTA>`
- **Empty / Loading / Edge State Patterns**: `<Real shipped patterns observed>`

## 3. Firecrawl Live-Web & Competitor Findings

- **Domain Terminology & Navigation Labels**: `<Authentic vocabulary used by real products in this category>`
- **Observed Visual Systems**: `<Surface tones, typography pairings, spacing/density, any extracted CSS vars/hex>`
- **Measured Reference Colors (if extracted via `color_extract.py`)**: `<Exact HEX / OKLCH or None>`

## 4. Adopt / Adapt / Avoid Matrix

| Pattern / Decision | Source Product | Verdict (`ADOPT` / `ADAPT` / `AVOID`) | Rationale for This Repo                   |
| :----------------- | :------------- | :------------------------------------ | :---------------------------------------- |
| `<Pattern>`        | `<Product>`    | `ADOPT`                               | `<Why it raises quality without cloning>` |

## 5. Proposed Concept Directions _(only when `BRIEF.md` requests `compare-concepts`)_

1. **Concept A (`concept-a`) — `<Name>`**: `<Layout geometry + surface tone + typography + density>`
2. **Concept B (`concept-b`) — `<Name>`**: `<Must differ on >=3 axes from Concept A>`
3. **Concept C (`concept-c`, optional) — `<Name>`**: `<Must differ on >=3 axes from A & B>`
