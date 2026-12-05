# UI_SPEC.md — Design-to-Code Implementation Contract

> Builders must read BOTH `DESIGN.md` (raw `:root` tokens & copy) and `UI_SPEC.md` (structure, props, bindings, a11y, motion).

## 1. Build Target & Runtime Constraints

- **Mode**: `[app-repo | single-file-jsx | bundled-html-artifact]`
- **Allowed Imports**: `<e.g., react, lucide-react, recharts | exact repo deps>`
- **Forbidden**: `<e.g., next/*, fs, local relative img paths>`
- **Breakpoints**: `mobile (<640px)`, `tablet (640–1023px)`, `desktop (>=1024px)`

## 2. Component Tree & Builder Split

| Component     | Tier               | File / Section                   | Responsibility               | Props / Owned State           |
| :------------ | :----------------- | :------------------------------- | :--------------------------- | :---------------------------- |
| `AppShell`    | `SHELL` (`sonnet`) | `src/App.tsx`                    | Grid layout, nav, modal root | `activeView`, `isSidebarOpen` |
| `StatusBadge` | `LEAF` (`haiku`)   | `src/components/StatusBadge.tsx` | Icon + label status pill     | `tone`, `label`               |

## 3. Token-to-Slot Binding Table

| Element / Slot | Background                 | Text                        | Border / Ring                          | Radius |
| :------------- | :------------------------- | :-------------------------- | :------------------------------------- | :----- |
| Page Canvas    | `var(--color-bg-page)`     | `var(--color-text-primary)` | —                                      | `0`    |
| Card / Panel   | `var(--color-surface-1)`   | `var(--color-text-primary)` | `1px solid var(--color-border-subtle)` | `10px` |
| Primary CTA    | `var(--color-accent-fill)` | `var(--color-accent-ink)`   | `focus-visible: 2px offset ring`       | `8px`  |

## 4. Layout & Responsive Mechanics

- **Desktop**: `<Exact CSS grid/flex tracks, max-width, sticky regions>`
- **Mobile**: `<Exact collapse/drawer behavior, touch targets >=44px>`
- **Overflow / Truncation**: `<line-clamp / ellipsis / min-w-0 flex rules>`

## 5. State & Edge-Case Matrix

| Component | `hover`   | `focus-visible` | `disabled`         | `loading`    | `empty`        | `error`                  |
| :-------- | :-------- | :-------------- | :----------------- | :----------- | :------------- | :----------------------- |
| `<Name>`  | `<token>` | `<ring>`        | `<opacity/cursor>` | `<skeleton>` | `<copy + CTA>` | `<inline alert + retry>` |

## 6. Accessibility & Keyboard Contract

- **Landmarks**: `<header>`, `<nav aria-label="...">`, `<main>`, `<footer>`
- **Heading Hierarchy**: Single `<h1>` -> `<h2>` -> `<h3>` (no skipped levels)
- **Keyboard**: Tab order, `Escape` closes drawers/modals, focus returns to trigger
- **Non-Color Indicators**: Status always pairs color with icon + text label

## 7. Motion Specification

- **Controls / Hover**: `150ms cubic-bezier(0.2, 0, 0, 1)` (background, border, transform only)
- **Drawers / Modals**: `220ms cubic-bezier(0.16, 1, 0.3, 1)` enter / `160ms` exit
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables non-essential transforms
