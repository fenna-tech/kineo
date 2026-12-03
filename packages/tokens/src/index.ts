/**
 * Kineō design tokens, shared by the desktop (HeroUI) and phone (HeroUI Native)
 * themes. Values come from the root DESIGN.md (the Figma "Tokens & DESIGN.md" page):
 * warm OKLCH neutrals (hue 75) and one teal accent (hue 182). `heroui.css` applies them
 * to HeroUI v3 and `heroui-native.css` to HeroUI Native; tests keep them in sync.
 */

export const colors = {
  /** Accent: focus rings, the active nav item, selected controls, icons (accent/fill). */
  primary: "#007A6B",
  /** Primary buttons and text links (accent/fill): white text on it is 5.17:1. */
  primaryStrong: "#007A6B",
  /** Hover on primary buttons and links (accent/hover). */
  primaryStrongHover: "#006255",
  /** Text on top of `primaryStrong` (accent/ink). */
  onPrimary: "#FFFFFF",
  /** Accent text on the light tint (accent/text): 6.74:1. */
  textOnTint: "#006255",
  /** Selected rows, chosen options, info callouts (accent/tint). */
  tint: "#E7FAF6",
  /** Page background (bg/page). */
  pageBackground: "#FBFAF8",
  /** Cards, tables, dialogs (bg/surface). */
  surface: "#FFFFFF",
  /** Quiet panels, table headers, segmented controls (bg/subtle). */
  subtle: "#F4F2EF",
  /** Hover fill, skeletons, progress tracks (bg/muted). */
  muted: "#ECE9E5",
  /** The desktop sidebar (bg/sidebar). */
  sidebar: "#F4F2EF",
  /** Body text (text/primary): 17.16:1 on the page. */
  text: "#191713",
  /** Secondary text (text/secondary): 6.87:1 on the page. */
  mutedText: "#5B5752",
  /** Dividers, card and table borders (border/subtle). */
  border: "#E3DFDA",
  /** Hovered borders, secondary button outlines (border/strong). */
  borderStrong: "#CECAC4",
  /** Input fill at rest (bg/subtle); inputs turn `surface` with an accent border on focus. */
  inputFill: "#F4F2EF",
  /** Placeholder text (text/placeholder): 5.03:1 on `inputFill`. */
  placeholder: "#6B6761",
  error: "#B02B27",
  onError: "#FFFFFF",
  /** Light background behind `error` text (status/error-bg). */
  errorTint: "#FFEDEB",
  /** Input border at rest (border/input). */
  inputEdge: "#A29E98",
  /** Track of a switch that's off: 3:1 on a card, so it doesn't vanish (text/placeholder). */
  controlTrack: "#6B6761",
  /** Funding chip text (text/secondary). */
  chipText: "#5B5752",
} as const;

/**
 * Status tags (pills) for visits and invoices. Each pairs text with a light
 * background at 4.5:1 or more. A tag also shows its label and an icon, so status
 * never depends on colour alone.
 */
export const statusTags = {
  notInvoiced: { label: "Not invoiced", text: "#5B5752", background: "#F4F2EF" },
  draft: { label: "Draft", text: "#246099", background: "#E9F5FF" },
  sent: { label: "Waiting on payment", text: "#8A5600", background: "#FFF4D7" },
  paid: { label: "Paid", text: "#196632", background: "#E6FAE9" },
  cancelled: { label: "Cancelled", text: "#5B5752", background: "#ECE9E5" },
  error: { label: "Error", text: "#B02B27", background: "#FFEDEB" },
} as const;

export type StatusTagToken = keyof typeof statusTags;

/** A visit's or invoice's state: not on an invoice yet, or its invoice's status. */
export type TaggedStatus = "uninvoiced" | "draft" | "sent" | "paid" | "cancelled";

/** The tag a visit or invoice state shows. */
export function statusTagFor(status: TaggedStatus): Exclude<StatusTagToken, "error"> {
  return status === "uninvoiced" ? "notInvoiced" : status;
}

/**
 * Dark palette, with the same roles as `colors`: warm near-black pages, surfaces
 * with a 1px ring rather than shadows, and a lighter teal with dark ink on buttons.
 * Invoices and invoice previews stay on white paper with their light colours.
 */
export const darkColors = {
  primary: "#2BB39F",
  primaryStrong: "#2BB39F",
  primaryStrongHover: "#4CC7B4",
  /** Dark ink on the light teal: 5.90:1. */
  onPrimary: "#062A24",
  textOnTint: "#7DDBCB",
  tint: "#12302B",
  pageBackground: "#141311",
  surface: "#1C1B18",
  subtle: "#25231F",
  muted: "#2E2B27",
  sidebar: "#181714",
  text: "#F2F0EC",
  mutedText: "#A9A49C",
  border: "#33302B",
  borderStrong: "#4A4640",
  inputFill: "#25231F",
  placeholder: "#96918A",
  error: "#F59A93",
  onError: "#3A1715",
  errorTint: "#3A1715",
  inputEdge: "#6E6962",
  /** Switch off track: the input edge, 3.17:1 on a card and 4.78:1 under the knob. */
  controlTrack: "#6E6962",
  chipText: "#A9A49C",
} as const satisfies Record<ColorToken, string>;

/** Status tags for the dark palette: dark fills with light text, same hues as `statusTags`. */
export const darkStatusTags = {
  notInvoiced: { label: "Not invoiced", text: "#A9A49C", background: "#2E2B27" },
  draft: { label: "Draft", text: "#8CC4F5", background: "#15263A" },
  sent: { label: "Waiting on payment", text: "#F2C46B", background: "#33270E" },
  paid: { label: "Paid", text: "#7FD69A", background: "#12301B" },
  cancelled: { label: "Cancelled", text: "#A9A49C", background: "#33302B" },
  error: { label: "Error", text: "#F59A93", background: "#3A1715" },
} as const satisfies Record<StatusTagToken, { label: string; text: string; background: string }>;

export type ColorScheme = "light" | "dark";

/** The app palette for each appearance. */
export const themeColors = {
  light: colors,
  dark: darkColors,
} as const satisfies Record<ColorScheme, Record<ColorToken, string>>;

/** Status tags for each appearance. */
export const themeStatusTags = {
  light: statusTags,
  dark: darkStatusTags,
} as const;

/**
 * Icons for status tags (16×16 viewBox, stroked with the tag's text colour), so
 * status never depends on colour alone: a dashed circle, a pencil, a clock, a tick,
 * a crossed-out circle and an alert. `circle` is a full circle of radius 6 at the centre.
 */
export const statusTagIcons = {
  notInvoiced: { circle: "dashed", path: null },
  draft: { circle: null, path: "M3 13l1-3 7-7 2 2-7 7z" },
  sent: { circle: "solid", path: "M8 5v3l2 2" },
  paid: { circle: null, path: "M3 8.5l3 3 7-7" },
  cancelled: { circle: "solid", path: "M4 12l8-8" },
  error: { circle: "solid", path: "M8 5v4M8 11v.5" },
} as const satisfies Record<
  StatusTagToken,
  { circle: "dashed" | "solid" | null; path: string | null }
>;

/**
 * Corner radius in px (DESIGN.md §4): 6 for controls (inputs, buttons), 8 for cards
 * and tables, 12 for dialogs and sheets, and pills for tags and chips.
 */
export const radius = {
  sm: 4,
  /** Inputs, buttons, segmented controls. */
  md: 6,
  /** Cards and tables. */
  lg: 8,
  /** Dialogs, sheets, popovers. */
  xl: 12,
  /** Chips and status tags. */
  pill: 9999,
} as const;

/** 4-pt spacing scale (DESIGN.md §4). */
export const space = [4, 8, 12, 16, 20, 24, 32, 40, 48] as const;

/**
 * IBM Plex Sans (400, 500, 600). Amounts, dates, quantities and invoice numbers use
 * tabular figures (`font-variant-numeric: tabular-nums`, `fontVariant: ["tabular-nums"]`).
 */
export const font = {
  family: "IBM Plex Sans",
  /** Full CSS stack, with system fallbacks. */
  stack:
    '"IBM Plex Sans Variable", "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
} as const;

/** The type scale (DESIGN.md §3): size / line height in px and weight. */
export const typeScale = {
  display: { size: 28, lineHeight: 36, weight: 600, letterSpacing: -0.3 },
  title: { size: 20, lineHeight: 28, weight: 600, letterSpacing: 0 },
  heading: { size: 16, lineHeight: 24, weight: 600, letterSpacing: 0 },
  body: { size: 14, lineHeight: 20, weight: 400, letterSpacing: 0 },
  bodyStrong: { size: 14, lineHeight: 20, weight: 500, letterSpacing: 0 },
  label: { size: 13, lineHeight: 18, weight: 500, letterSpacing: 0 },
  caption: { size: 12, lineHeight: 16, weight: 400, letterSpacing: 0 },
  numeric: { size: 14, lineHeight: 20, weight: 500, letterSpacing: 0 },
  numericLarge: { size: 32, lineHeight: 40, weight: 600, letterSpacing: 0 },
} as const;

/**
 * Names the phone app loads IBM Plex Sans's static weights under (with expo-font), and
 * that `heroui-native.css` refers to. React Native picks a font by name, not weight.
 */
export const nativeFontFaces = {
  normal: "IBMPlexSans-Regular",
  medium: "IBMPlexSans-Medium",
  semibold: "IBMPlexSans-SemiBold",
  bold: "IBMPlexSans-Bold",
} as const;

/**
 * Cards and tables use a 1px `border` ring, not a shadow (DESIGN.md §4). Shadows are
 * only for menus, dialogs and toasts.
 */
export const shadows = {
  card: "0 0 0 1px #E3DFDA",
  overlay: "0 4px 12px 0 rgba(25, 23, 19, 0.08), 0 16px 32px 0 rgba(25, 23, 19, 0.12)",
} as const;

/** Smallest touch target in px (design rule). */
export const minTouchTarget = 44;

export type ColorToken = keyof typeof colors;

/**
 * Invoice style accent colours (desktop Invoice style screen). Each is used for
 * headings and lines on a white invoice page, so each reaches 4.5:1 on white.
 */
export const invoiceAccents = {
  sky: { label: "Sky", hex: "#0369A1" },
  forest: { label: "Forest", hex: "#166534" },
  ocean: { label: "Ocean", hex: "#0F766E" },
  plum: { label: "Plum", hex: "#86198F" },
  charcoal: { label: "Charcoal", hex: "#374151" },
} as const;

/**
 * Invoice style fonts. "Clean" is Inter and "Nunito" is Nunito, both bundled with
 * the desktop app as variable fonts; "Serif" uses system serif fonts. Invoices keep
 * Inter for "Clean" so sent invoices look the same after the app moved to IBM Plex Sans.
 */
export const invoiceFonts = {
  clean: {
    label: "Clean",
    stack: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
  },
  serif: { label: "Serif", stack: 'Georgia, Cambria, "Times New Roman", serif' },
  nunito: {
    label: "Nunito",
    stack: '"Nunito Variable", Nunito, "Avenir Next", "Segoe UI", system-ui, sans-serif',
  },
} as const;

export type InvoiceAccentToken = keyof typeof invoiceAccents;
export type InvoiceFontToken = keyof typeof invoiceFonts;

/**
 * Icons for the funding chip (a building for a funder, a person for self-pay, a dashed
 * ring for a funding that has ended), as stroke paths so both apps draw the same shapes.
 * Stroke `currentColor`; width 2 in the 24 box, 1.6 in the 16 box; drawn at 14 px.
 */
export const fundingChipIcons = {
  funding: {
    viewBox: "0 0 24 24",
    paths: ["M4 21V5l8-2 8 2v16M9 9h2M13 9h2M9 13h2M13 13h2M10 21v-4h4v4"],
    circles: [],
  },
  selfPay: {
    viewBox: "0 0 24 24",
    paths: ["M4 21c1-4 4-6 8-6s7 2 8 6"],
    circles: [{ cx: 12, cy: 8, r: 4, dashed: false }],
  },
  ended: {
    viewBox: "0 0 16 16",
    paths: [],
    circles: [{ cx: 8, cy: 8, r: 6, dashed: true }],
  },
} as const;
