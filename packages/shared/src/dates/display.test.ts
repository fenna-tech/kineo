import { describe, expect, it } from "vitest";
import {
  formatNoteTitle,
  formatDayMonth,
  formatDayMonthYear,
  formatEdited,
  formatInvoiceDate,
  INVOICE_DATE_FORMATS,
  formatLastVisit,
  formatLongDate,
  formatTodayTitle,
  formatWeekdayDayMonth,
  isNoteShortened,
  localDateString,
  noteExcerpt,
} from "./display";

describe("formatDayMonth", () => {
  it("writes the day then the month", () => {
    expect(formatDayMonth("2026-11-04")).toBe("4 Nov");
    expect(formatDayMonth("2026-01-31")).toBe("31 Jan");
  });

  it("adds the year only when it differs from today's", () => {
    expect(formatDayMonth("2026-11-04", "2026-11-12")).toBe("4 Nov");
    expect(formatDayMonth("2025-12-30", "2026-01-02")).toBe("30 Dec 2025");
  });

  it("refuses dates that aren't YYYY-MM-DD", () => {
    expect(() => formatDayMonth("Nov 4")).toThrow(RangeError);
    expect(() => formatDayMonth("2026-13-01")).toThrow(RangeError);
    expect(() => formatDayMonth("2026-00-10")).toThrow(RangeError);
  });
});

describe("formatLongDate", () => {
  it("writes the day, the whole month and the year", () => {
    expect(formatLongDate("2026-12-06")).toBe("6 December 2026");
    expect(formatLongDate("2026-11-12")).toBe("12 November 2026");
  });
});

describe("formatWeekdayDayMonth", () => {
  it("writes the weekday, then the day and whole month", () => {
    expect(formatWeekdayDayMonth("2026-12-06")).toBe("Sunday, 6 December");
    expect(formatWeekdayDayMonth("2027-01-01")).toBe("Friday, 1 January");
  });
});

describe("formatTodayTitle", () => {
  it("titles the note with today's date", () => {
    expect(formatTodayTitle("2026-11-12")).toBe("Today, 12 Nov");
  });

  it("can write the whole month", () => {
    expect(formatTodayTitle("2026-11-12", true)).toBe("Today, 12 November");
    expect(formatTodayTitle("2026-05-02", true)).toBe("Today, 2 May");
  });
});

describe("formatLastVisit", () => {
  it("says today, or the date", () => {
    expect(formatLastVisit("2026-11-12", "2026-11-12")).toBe("Last visit today");
    expect(formatLastVisit("2026-11-04", "2026-11-12")).toBe("Last visit 4 Nov");
    expect(formatLastVisit("2025-10-29", "2026-11-12")).toBe("Last visit 29 Oct 2025");
  });
});

describe("formatEdited", () => {
  it("shows the local time with two digits", () => {
    expect(formatEdited(new Date(2026, 10, 12, 10, 42).toISOString())).toBe("Edited 10:42");
    expect(formatEdited(new Date(2026, 10, 12, 9, 5).toISOString())).toBe("Edited 09:05");
    expect(formatEdited(new Date(2026, 10, 12, 0, 0).toISOString())).toBe("Edited 00:00");
  });

  it("refuses something that isn't a time", () => {
    expect(() => formatEdited("yesterday")).toThrow(RangeError);
  });
});

describe("noteExcerpt", () => {
  it("returns a short note whole, on one line", () => {
    expect(noteExcerpt("Ankle  ROM\nimproved.")).toBe("Ankle ROM improved.");
  });

  it("returns nothing for an empty note", () => {
    expect(noteExcerpt("")).toBe("");
    expect(noteExcerpt("  \n ")).toBe("");
  });

  it("cuts a long note at a word and ends with an ellipsis", () => {
    const note =
      "Ankle ROM improved, dorsiflexion 15°. Single-leg balance 20 s. Progressed to calf raises 3×12.";
    const excerpt = noteExcerpt(note, 60);
    expect(excerpt).toBe("Ankle ROM improved, dorsiflexion 15°. Single-leg balance 20…");
    expect(excerpt.length).toBeLessThanOrEqual(61);
  });

  it("cuts a single long word where it must", () => {
    expect(noteExcerpt("x".repeat(100), 10)).toBe(`${"x".repeat(10)}…`);
  });

  it("keeps a note exactly at the limit", () => {
    expect(noteExcerpt("a".repeat(80), 80)).toBe("a".repeat(80));
  });
});

describe("isNoteShortened", () => {
  it("treats empty and whitespace-only notes as not shortened", () => {
    expect(isNoteShortened("")).toBe(false);
    expect(isNoteShortened("  \n ")).toBe(false);
  });

  it("treats a note at the exact limit as not shortened", () => {
    expect(isNoteShortened("a".repeat(80))).toBe(false);
    expect(isNoteShortened("a".repeat(40), 40)).toBe(false);
  });

  it("treats a note at max + 1 as shortened", () => {
    expect(isNoteShortened("a".repeat(81))).toBe(true);
    expect(isNoteShortened("a".repeat(41), 40)).toBe(true);
  });

  it("does not count extra spaces or newlines toward shortening", () => {
    const rawNote = `Line one.\n\n\n     \n\n     ${"b".repeat(58)}     \n\n     \n\nLine two.`;
    expect(rawNote.length).toBeGreaterThan(80);
    expect(isNoteShortened(rawNote, 80)).toBe(false);
    expect(noteExcerpt(rawNote, 80)).not.toContain("…");
  });

  it("treats long multi-line notes whose collapsed length exceeds max as shortened", () => {
    const longNote =
      "Subjective:\nPatient reports reduced morning stiffness.\n\nObjective:\nCervical rotation: Left 65°, Right 70°.\nPlan:\nContinue cervical retraction exercises.";
    expect(isNoteShortened(longNote, 80)).toBe(true);
    expect(noteExcerpt(longNote, 80)).toContain("…");
  });
});

describe("localDateString", () => {
  it("is the local calendar date, padded", () => {
    expect(localDateString(new Date(2026, 10, 2, 23, 59))).toBe("2026-11-02");
    expect(localDateString(new Date(2026, 0, 31, 0, 0))).toBe("2026-01-31");
  });
});

describe("formatDayMonthYear", () => {
  it("writes the day, short month and year", () => {
    expect(formatDayMonthYear("2026-04-01")).toBe("1 Apr 2026");
    expect(formatDayMonthYear("2027-03-31")).toBe("31 Mar 2027");
    expect(formatDayMonthYear("2026-09-05")).toBe("5 Sep 2026");
  });

  it("refuses dates that aren't YYYY-MM-DD", () => {
    expect(() => formatDayMonthYear("1 Apr 2026")).toThrow(RangeError);
  });
});

describe("formatNoteTitle", () => {
  it("is today's title for today, and names another day", () => {
    expect(formatNoteTitle("2026-11-12", "2026-11-12", true)).toBe("Today, 12 November");
    expect(formatNoteTitle("2026-11-11", "2026-11-12", true)).toBe("Visit on 11 November");
    expect(formatNoteTitle("2026-11-11", "2026-11-12")).toBe("Visit on 11 Nov");
    expect(formatNoteTitle("2025-12-30", "2026-01-02", true)).toBe("Visit on 30 December 2025");
  });
});

describe("formatInvoiceDate", () => {
  it("prints each format", () => {
    expect(INVOICE_DATE_FORMATS.map((format) => formatInvoiceDate("2026-12-06", format))).toEqual([
      "December 6, 2026",
      "6 December 2026",
      "6 Dec 2026",
      "2026-12-06",
    ]);
  });

  it("keeps single-digit days and months as they are, padded only in the ISO date", () => {
    expect(formatInvoiceDate("2026-01-05", "month_day_year")).toBe("January 5, 2026");
    expect(formatInvoiceDate("2026-01-05", "iso")).toBe("2026-01-05");
  });

  it("refuses a date that isn't YYYY-MM-DD", () => {
    expect(() => formatInvoiceDate("6 Dec 2026", "iso")).toThrow(RangeError);
  });
});
