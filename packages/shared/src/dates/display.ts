/**
 * Short date and time wording for the note and Home screens ("12 Nov", "Today, 12 Nov",
 * "Last visit 4 Nov", "Edited 10:42"). Dates are calendar dates (YYYY-MM-DD) with no
 * time zone; only `formatEdited` takes an instant, shown in the device's own time zone.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parseDate(date: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const year = Number(match?.[1]);
  const month = Number(match?.[2]);
  const day = Number(match?.[3]);
  if (!match || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new RangeError("Date must be YYYY-MM-DD.");
  }
  return { year, month, day };
}

/** "12 Nov", with the year ("12 Nov 2025") when it isn't the same year as `today`. */
export function formatDayMonth(date: string, today?: string): string {
  const { year, month, day } = parseDate(date);
  const label = `${day} ${MONTHS[month - 1] ?? ""}`;
  return today !== undefined && parseDate(today).year !== year ? `${label} ${year}` : label;
}

/** "1 Apr 2026": day, short month and year, for dates typed into funding fields. */
export function formatDayMonthYear(date: string): string {
  const { year, month, day } = parseDate(date);
  return `${day} ${MONTHS[month - 1] ?? ""} ${year}`;
}

/** "6 December 2026": day, whole month and year, as printed on invoices. */
export function formatLongDate(date: string): string {
  const { year, month, day } = parseDate(date);
  return `${day} ${MONTHS_LONG[month - 1] ?? ""} ${year}`;
}

/**
 * How dates are printed on invoices, chosen in Price list and tax. The keys are stored
 * (practice_settings.invoice_date_format, invoices.date_format); the server allows
 * exactly these four.
 */
export const INVOICE_DATE_FORMATS = [
  "month_day_year",
  "day_month_year",
  "day_mon_year",
  "iso",
] as const;
export type InvoiceDateFormat = (typeof INVOICE_DATE_FORMATS)[number];
/** What invoices printed before the setting existed. */
export const DEFAULT_INVOICE_DATE_FORMAT: InvoiceDateFormat = "day_month_year";
/** Each format as the picker shows it: an example date. */
export const INVOICE_DATE_FORMAT_LABELS: Readonly<Record<InvoiceDateFormat, string>> = {
  month_day_year: "December 6, 2026",
  day_month_year: "6 December 2026",
  day_mon_year: "6 Dec 2026",
  iso: "2026-12-06",
};

/** A YYYY-MM-DD date as an invoice prints it, in the given format. */
export function formatInvoiceDate(date: string, format: InvoiceDateFormat): string {
  const { year, month, day } = parseDate(date);
  const long = MONTHS_LONG[month - 1] ?? "";
  if (format === "month_day_year") return `${long} ${day}, ${year}`;
  if (format === "day_month_year") return `${day} ${long} ${year}`;
  if (format === "day_mon_year") return `${day} ${MONTHS[month - 1] ?? ""} ${year}`;
  return date;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Sunday, 6 December": the weekday, day and whole month, for desktop's Home header. */
export function formatWeekdayDayMonth(date: string): string {
  const { year, month, day } = parseDate(date);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? "";
  return `${weekday}, ${day} ${MONTHS_LONG[month - 1] ?? ""}`;
}

/**
 * The title of the note box and of today's visit: "Today, 12 Nov", or with
 * `long` the whole month, "Today, 12 November" (desktop's note box).
 */
export function formatTodayTitle(today: string, long = false): string {
  if (!long) return `Today, ${formatDayMonth(today)}`;
  const { month, day } = parseDate(today);
  return `Today, ${day} ${MONTHS_LONG[month - 1] ?? ""}`;
}

/**
 * The note box's title for the day its note will be saved on: today's title, or for
 * another day "Visit on 11 Nov" ("Visit on 11 November" with `long`).
 */
export function formatNoteTitle(date: string, today: string, long = false): string {
  if (date === today) return formatTodayTitle(today, long);
  if (!long) return `Visit on ${formatDayMonth(date, today)}`;
  const { year, month, day } = parseDate(date);
  const label = `${day} ${MONTHS_LONG[month - 1] ?? ""}`;
  return `Visit on ${parseDate(today).year === year ? label : `${label} ${year}`}`;
}

/** "Last visit 4 Nov", or "Last visit today". */
export function formatLastVisit(visitDate: string, today: string): string {
  return visitDate === today
    ? "Last visit today"
    : `Last visit ${formatDayMonth(visitDate, today)}`;
}

/** "Edited 10:42": the time a note was last changed, 24-hour, in the device's time zone. */
export function formatEdited(isoTimestamp: string): string {
  const at = new Date(isoTimestamp);
  if (Number.isNaN(at.getTime())) throw new RangeError("Timestamp must be a valid date and time.");
  const hours = String(at.getHours()).padStart(2, "0");
  const minutes = String(at.getMinutes()).padStart(2, "0");
  return `Edited ${hours}:${minutes}`;
}

/** Collapses consecutive whitespace (including newlines) into a single space and trims ends. */
export function collapseNoteWhitespace(note: string): string {
  return note.replace(/\s+/g, " ").trim();
}

/** Whether `noteExcerpt(note, max)` would shorten `note`. */
export function isNoteShortened(note: string, max = 80): boolean {
  return collapseNoteWhitespace(note).length > max;
}

/**
 * One short line of a note for a list: whitespace collapsed, cut at a word at most
 * `max` characters long and ended with "…". An empty note gives an empty string.
 */
export function noteExcerpt(note: string, max = 80): string {
  const text = collapseNoteWhitespace(note);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const atWord = lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut;
  return `${atWord.replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** The calendar date (YYYY-MM-DD) of an instant in the device's own time zone. */
export function localDateString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole years between a date of birth and today (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by = 0, bm = 0, bd = 0] = dateOfBirth.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = today.split("-").map(Number);
  const hadBirthday = tm > bm || (tm === bm && td >= bd);
  return ty - by - (hadBirthday ? 0 : 1);
}
