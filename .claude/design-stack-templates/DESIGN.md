# DESIGN.md — Visual Direction, Measured Tokens & Copy

## 1. Aesthetic Direction & Anti-Slop Contract

- **Product / Surface**: `<Name or "Your product" (NO-BRAND if none supplied)>`
- **Target Mode**: `[app-repo | single-file-jsx | bundled-html-artifact]`
- **Direction**: `<2–3 sentences: concrete visual tone, density, surface/border strategy, and what makes it distinct>`
- **Explicit Bans**: No default indigo/purple gradients (unless `OVERRIDE` with verified brand source), no 3-card emoji grids, no decorative glassmorphism, no invented testimonials or metrics (`NO-PROOF` if none supplied).

## 2. Measured Color System (Source & Contrast Verified)

- **Extraction Source**: `[color_extract.py <path> | Figma get_variable_defs | existing CSS | new OKLCH system]`
- **Primary Filled Action Rule**: Only 1 primary filled CTA per view (`--color-accent-fill`); peer actions stay neutral.

```css
:root {
  /* Primitives (never referenced directly in components) */
  --neutral-50: oklch(0.985 0.003 75);
  --neutral-100: oklch(0.962 0.005 75);
  --neutral-200: oklch(0.905 0.008 75);
  --neutral-600: oklch(0.46 0.01 75);
  --neutral-900: oklch(0.205 0.008 75);

  --accent-600: oklch(0.51 0.115 182);
  --accent-700: oklch(0.435 0.1 182);

  /* Semantic Tokens (components consume ONLY these) */
  --color-bg-page: var(--neutral-50);
  --color-surface-1: #ffffff;
  --color-surface-2: var(--neutral-100);
  --color-border-subtle: var(--neutral-200);
  --color-text-primary: var(--neutral-900);
  --color-text-secondary: var(--neutral-600);
  --color-accent-fill: var(--accent-600);
  --color-accent-hover: var(--accent-700);
  --color-accent-ink: #ffffff;
}
```

### Measured Contrast Table (`contrast_check.py` Output)

| Role Pair       | Foreground | Background | WCAG 2.2  | APCA Lc  | Status     |
| :-------------- | :--------- | :--------- | :-------- | :------- | :--------- |
| Body on page    | `#1C1917`  | `#FAFAF9`  | `17.45:1` | `+103.2` | PASS (AAA) |
| Muted on page   | `#57534E`  | `#FAFAF9`  | `7.34:1`  | `+77.1`  | PASS (AAA) |
| Primary CTA ink | `#FFFFFF`  | `#0F766E`  | `5.44:1`  | `-76.4`  | PASS (AA)  |

## 3. Typography

- **Display**: `<Font family, weight, tracking>`
- **Body**: `<Font family, base size, line-height>`
- **Mono / Data**: `<Font family, tabular-nums usage>`
- **Type Scale**: `h1 / h2 / h3 / body / label / caption`

## 4. Authentic Copy & States

- **Headline**: `<Real copy>`
- **Primary CTA**: `<Verb + object>`
- **Empty State**: `<What is empty + next action>`
- **Error State**: `<What failed + recovery action>`
- **Proof Status**: `[User-supplied | NO-PROOF: user supplied none]`

## 5. Single-View Structure _(optional — used only when skipping Layer 2 `ui-architect`)_

- `<Ordered sections, responsive behavior, and key interactive controls>`
