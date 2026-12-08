# DESIGN.md

Kineō: visual direction, measured tokens and copy.

This is the source of truth for the redesign. It replaces the old `@kineo/tokens` values (owner decision, 2 Dec 2026). It is transcribed from the "DESIGN.md" frame on the Tokens page of the Figma file ([kineo](https://www.figma.com/design/0zNliT7GKqq3eUlXglykJ3/kineo)), and the values in `packages/tokens` match it.

## 1. Aesthetic direction and anti-slop contract

Product: Kineō. Target mode: app repo (Tauri desktop with HeroUI v3, Expo phone with HeroUI Native).

Direction: a quiet, professional productivity tool for solo practitioners and small care teams.

- Pages are warm off-white with stone greys.
- One teal accent, used only for the primary action, focus and selection.
- Dense list-detail layouts with a left sidebar. Tables for patients and invoices.
- 1px borders instead of shadows.
- Colour carries status only.
- Warmth lives in copy, empty states and onboarding, not in decoration.

Bans:

- No indigo or purple gradients.
- No 3-card emoji grids.
- No glassmorphism.
- No invented testimonials or metrics (NO-PROOF).
- No uppercase labels.
- No more than one filled button per view.
- No status shown by colour alone.

## 2. Measured colour system (light / dark)

Primitives are warm OKLCH neutrals (hue 75) and a teal accent (hue 182). Components use only these semantic variables (the Figma "Color" collection). There is one primary filled action per view.

| Variable           | Light                  | Dark                   | Token (`colors` / `darkColors`)   |
| ------------------ | ---------------------- | ---------------------- | --------------------------------- |
| `bg/page`          | `#FBFAF8`              | `#141311`              | `pageBackground`                  |
| `bg/surface`       | `#FFFFFF`              | `#1C1B18`              | `surface`                         |
| `bg/subtle`        | `#F4F2EF`              | `#25231F`              | `subtle`, `inputFill`             |
| `bg/muted`         | `#ECE9E5`              | `#2E2B27`              | `muted`                           |
| `bg/sidebar`       | `#F4F2EF`              | `#181714`              | `sidebar`                         |
| `border/subtle`    | `#E3DFDA`              | `#33302B`              | `border`                          |
| `border/strong`    | `#CECAC4`              | `#4A4640`              | `borderStrong`                    |
| `border/input`     | `#A29E98`              | `#6E6962`              | `inputEdge`                       |
| `text/primary`     | `#191713`              | `#F2F0EC`              | `text`                            |
| `text/secondary`   | `#5B5752`              | `#A9A49C`              | `mutedText`, `chipText`           |
| `text/placeholder` | `#6B6761`              | `#96918A`              | `placeholder`                     |
| `accent/fill`      | `#007A6B`              | `#2BB39F`              | `primary`, `primaryStrong`        |
| `accent/hover`     | `#006255`              | `#4CC7B4`              | `primaryStrongHover`              |
| `accent/ink`       | `#FFFFFF`              | `#062A24`              | `onPrimary`                       |
| `accent/tint`      | `#E7FAF6`              | `#12302B`              | `tint`                            |
| `accent/text`      | `#006255`              | `#7DDBCB`              | `textOnTint`                      |
| `status/draft`     | `#246099` on `#E9F5FF` | `#8CC4F5` on `#15263A` | `statusTags.draft`                |
| `status/waiting`   | `#8A5600` on `#FFF4D7` | `#F2C46B` on `#33270E` | `statusTags.sent`                 |
| `status/paid`      | `#196632` on `#E6FAE9` | `#7FD69A` on `#12301B` | `statusTags.paid`                 |
| `status/error`     | `#B02B27` on `#FFEDEB` | `#F59A93` on `#3A1715` | `statusTags.error`, `error`       |
| `status/neutral`   | `#5B5752` on `#F4F2EF` | `#A9A49C` on `#2E2B27` | `statusTags.notInvoiced`          |
| `paper/white`      | `#FFFFFF`              | `#FFFFFF`              | Invoices and previews, both modes |

Some colours are not in the Figma collection and are picked from it in code:

- **Switch off track** (`controlTrack`): `text/placeholder` in light and `border/input` in dark. Each reaches 3:1 on a card.
- **Cancelled tag:** uses `status/neutral` text on a darker grey (`bg/muted` in light, `border/subtle` in dark), so it is not the same grey as Not invoiced.
- **Invoice accents** (Invoice style) are not in the collection: invoices are printed on white paper, so they keep their own five accents, each 4.5:1 on white.

### 2a. Measured contrast table

| Role pair                  | Foreground | Background | WCAG 2.2 | Status |
| -------------------------- | ---------- | ---------- | -------- | ------ |
| Body on page               | `#191713`  | `#FBFAF8`  | 17.16:1  | AAA    |
| Secondary on page          | `#5B5752`  | `#FBFAF8`  | 6.87:1   | AA     |
| Secondary on input fill    | `#5B5752`  | `#F4F2EF`  | 6.41:1   | AA     |
| Placeholder on input fill  | `#6B6761`  | `#F4F2EF`  | 5.03:1   | AA     |
| Primary button ink         | `#FFFFFF`  | `#007A6B`  | 5.17:1   | AA     |
| Accent text on tint        | `#006255`  | `#E7FAF6`  | 6.74:1   | AA     |
| Draft tag                  | `#246099`  | `#E9F5FF`  | 5.91:1   | AA     |
| Waiting tag                | `#8A5600`  | `#FFF4D7`  | 5.62:1   | AA     |
| Paid tag                   | `#196632`  | `#E6FAE9`  | 6.43:1   | AA     |
| Error tag                  | `#B02B27`  | `#FFEDEB`  | 5.76:1   | AA     |
| Dark: body on page         | `#F2F0EC`  | `#141311`  | 16.31:1  | AAA    |
| Dark: secondary on surface | `#A9A49C`  | `#1C1B18`  | 6.95:1   | AA     |
| Dark: button ink           | `#062A24`  | `#2BB39F`  | 5.90:1   | AA     |

`packages/tokens/tests/tokens.test.ts` re-measures these pairs and the status tags.

## 3. Typography

IBM Plex Sans (Regular 400, Medium 500, SemiBold 600) replaces Inter (owner decision: follow the antislop rule). It is humanist, clinical and made for dense UI.

- Turn on tabular figures for every amount, date, quantity and invoice number: `font-variant-numeric: tabular-nums` on desktop, `fontVariant: ["tabular-nums"]` on the phone.
- Use sentence case everywhere.
- It ships via `@expo-google-fonts/ibm-plex-sans` on the phone and a self-hosted woff2 on desktop (`@fontsource-variable/ibm-plex-sans`).
- Invoices keep their own font choice ("Clean" is still Inter), so sent invoices don't change.

| Style         | Size / line height | Weight   | Example                             |
| ------------- | ------------------ | -------- | ----------------------------------- |
| Display       | 28/36, −0.3 px     | SemiBold | Who are you seeing today?           |
| Title         | 20/28              | SemiBold | Who are you seeing today?           |
| Heading       | 16/24              | SemiBold | Who are you seeing today?           |
| Body          | 14/20              | Regular  | Who are you seeing today?           |
| Body strong   | 14/20              | Medium   | Who are you seeing today?           |
| Label         | 13/18              | Medium   | Who are you seeing today?           |
| Caption       | 12/16              | Regular  | Who are you seeing today?           |
| Numeric       | 14/20              | Medium   | $1,240.00 INV-2026-0042 12 Nov 2026 |
| Numeric large | 32/40              | SemiBold | $1,240.00 INV-2026-0042 12 Nov 2026 |

`typeScale` in `@kineo/tokens` has these values.

## 4. Space, radius, density

- **Spacing:** a 4-pt scale: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48. Use 8 inside a group, 16 between rows, and 24–32 between groups.
- **Radius:** 6 for controls, 8 for cards and tables, 12 for dialogs and sheets, full for tags.
- **Desktop sizes:** rows are 40px. Controls are 36px, or 32 in toolbars.
- **Phone:** touch targets are at least 44px.
- **Borders and shadows:** borders are 1px `border/subtle`. Shadows are only on menus, dialogs and toasts.

## 5. Layout

### Desktop

Tauri, 1440 reference width, 1024 minimum.

- **Sidebar (240px):**
  - Practice switcher
  - Search (⌘K)
  - Home
  - Patients
  - Invoices
  - Ready to invoice, with a count
  - At the bottom: Settings (funding types are a page in Settings)
  - Sync status: a small dot by the practice name, shown only while changes haven't synced or the app is offline (muted while syncing, amber offline, red when changes are refused), and gone once everything has synced
- **Content:** list-detail.
  - Tables have a toolbar of tabs and filters.
  - Detail pages have a facts column (320px) and a main column.
  - One primary action sits at the top right of the content header.

### Phone

Expo, 390 reference width.

- A bottom tab bar: Home · Patients · Invoices · Settings.
- Sync status: a dot badge on the Settings tab, shown only while changes haven't synced or the phone is offline.
- Large title headers.
- Lists instead of tables.
- Dialogs become sheets.
- The screen's primary action is pinned above the tab bar.

## 6. Practice profiles and terminology

The profile only changes words, visible fields, templates and invoice defaults. Every feature stays available.

| Profile                | People are called | Notes                                          | Invoices                                                                         |
| ---------------------- | ----------------- | ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Physio or rehab clinic | Patient           | Visits, with SOAP and treatment-note templates | Per visit, billed to the patient or a funder (Autism Funding, CYDB, ICBC)        |
| Care home              | Resident          | Daily care-note and incident templates         | Monthly and recurring, billed to the resident, family, an agency or the facility |
| Support worker         | Client            | Shift notes, with mileage line items           | Billed to the client, family or an agency, often fortnightly                     |

Care home residents also have these fields: room, admission date, funding source, and family or POA contact.

## 7. Authentic copy and states

| What            | Copy                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------- |
| Headline        | "Who are you seeing today?"                                                                       |
| Primary actions | Verb + object: "Save note", "Create invoice", "Send invoice", "Record payment"                    |
| Empty state     | Say what is empty and the next action: "No invoices waiting on payment. You're all caught up."    |
| Error           | Say what failed and how to recover: "Can't reach sign-in. Check your connection, then try again." |
| Offline         | "Saved on this device". Never alarming.                                                           |
| Pending buttons | Keep their width: "Saving…", "Sending…", "Preparing PDF…"                                         |
| Proof           | NO-PROOF: no testimonials or metrics have been supplied.                                          |
