import { formatDayMonthYear } from "../dates/display";

/**
 * Monthly invoice maths for care homes: which month to bill, how many days a stay
 * covers in it, and the prorated charge. Money is integer cents; the proration uses
 * bigint so there are no floats and no overflow.
 */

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

export interface BillingMonth {
  readonly year: number;
  /** 1 to 12. */
  readonly month: number;
  /** First day, YYYY-MM-DD. */
  readonly start: string;
  /** Last day, YYYY-MM-DD. */
  readonly end: string;
}

export interface StayDates {
  readonly admittedOn?: string | undefined;
  readonly dischargedOn?: string | undefined;
}

export interface MonthlyLine {
  readonly name: string;
  readonly unitPriceCents: number;
  readonly quantity: 1;
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

function parseDay(date: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError("Date must be YYYY-MM-DD.");
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** Days in a calendar month (month is 1 to 12). */
export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function monthRange(year: number, month: number): BillingMonth {
  const last = daysInCalendarMonth(year, month);
  const prefix = `${pad(year, 4)}-${pad(month)}`;
  return { year, month, start: `${prefix}-01`, end: `${prefix}-${pad(last)}` };
}

/**
 * The month to bill: the previous calendar month, in arrears, and only once today's
 * day of the month has reached the draft day. Otherwise null.
 */
export function billingMonthFor(today: string, draftDay: number): BillingMonth | null {
  const { year, month, day } = parseDay(today);
  if (!Number.isInteger(draftDay) || draftDay < 1 || draftDay > 28) {
    throw new RangeError("Draft day must be a whole number from 1 to 28.");
  }
  if (day < draftDay) return null;
  return month === 1 ? monthRange(year - 1, 12) : monthRange(year, month - 1);
}

/**
 * The inclusive days a stay overlaps a month, 0 if none. No admission date means here
 * since before the month; no discharge date means still here.
 */
export function daysInResidence(stay: StayDates, month: BillingMonth): number {
  const from =
    stay.admittedOn !== undefined && stay.admittedOn > month.start ? stay.admittedOn : month.start;
  const to =
    stay.dischargedOn !== undefined && stay.dischargedOn < month.end
      ? stay.dischargedOn
      : month.end;
  if (to < from) return 0;
  return parseDay(to).day - parseDay(from).day + 1;
}

/**
 * The rate for `days` of a month with `daysInMonth` days, rounded half up to the cent.
 * A full month is exactly the rate.
 */
export function monthlyChargeCents(rateCents: number, days: number, daysInMonth: number): number {
  if (!Number.isSafeInteger(rateCents) || rateCents < 0) {
    throw new RangeError("Rate must be a whole number of cents.");
  }
  if (!Number.isInteger(daysInMonth) || daysInMonth < 1) {
    throw new RangeError("Days in month must be a whole number of at least 1.");
  }
  if (!Number.isInteger(days) || days < 0 || days > daysInMonth) {
    throw new RangeError("Days must be a whole number within the month.");
  }
  const rate = BigInt(rateCents);
  const numerator = rate * BigInt(days);
  const divisor = BigInt(daysInMonth);
  return Number((2n * numerator + divisor) / (2n * divisor));
}

/**
 * The one invoice line for a resident's month, or null when they weren't there.
 * A full month reads "November 2026 accommodation" (or "{label} – November 2026");
 * part of a month reads "{label} – 1–14 Nov 2026".
 */
export function monthlyLine(input: {
  readonly rateCents: number;
  readonly label?: string | undefined;
  readonly details: StayDates;
  readonly month: BillingMonth;
}): MonthlyLine | null {
  const { rateCents, details, month } = input;
  const days = daysInResidence(details, month);
  if (days === 0) return null;
  const total = daysInCalendarMonth(month.year, month.month);
  const label = input.label?.trim() ?? "";
  const monthName = `${MONTHS_LONG[month.month - 1] ?? ""} ${month.year}`;
  let name: string;
  if (days === total) {
    name = label === "" ? `${monthName} accommodation` : `${label} – ${monthName}`;
  } else {
    const from =
      details.admittedOn !== undefined && details.admittedOn > month.start
        ? details.admittedOn
        : month.start;
    const to =
      details.dischargedOn !== undefined && details.dischargedOn < month.end
        ? details.dischargedOn
        : month.end;
    const range = `${parseDay(from).day}–${formatDayMonthYear(to)}`;
    name = `${label === "" ? "Accommodation" : label} – ${range}`;
  }
  return { name, unitPriceCents: monthlyChargeCents(rateCents, days, total), quantity: 1 };
}
