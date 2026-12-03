import { describe, expect, it } from "vitest";
import { billingMonthFor, daysInResidence, monthlyChargeCents, monthlyLine } from "../src";

const month = (year: number, m: number) => {
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const p = `${year}-${String(m).padStart(2, "0")}`;
  return { year, month: m, start: `${p}-01`, end: `${p}-${last}` };
};
const nov = month(2026, 11);

describe("billingMonthFor", () => {
  it("bills the previous month once the draft day is reached", () => {
    expect(billingMonthFor("2026-12-01", 1)).toEqual({
      year: 2026,
      month: 11,
      start: "2026-11-01",
      end: "2026-11-30",
    });
    expect(billingMonthFor("2026-12-15", 5)?.month).toBe(11);
  });

  it("waits before the draft day", () => {
    expect(billingMonthFor("2026-12-04", 5)).toBeNull();
    expect(billingMonthFor("2026-12-05", 5)?.month).toBe(11);
  });

  it("bills December in January", () => {
    expect(billingMonthFor("2027-01-10", 3)).toEqual({
      year: 2026,
      month: 12,
      start: "2026-12-01",
      end: "2026-12-31",
    });
  });

  it("handles February ends and the draft day limits", () => {
    expect(billingMonthFor("2028-03-01", 1)?.end).toBe("2028-02-29");
    expect(billingMonthFor("2027-03-28", 28)?.end).toBe("2027-02-28");
    expect(() => billingMonthFor("2026-12-01", 0)).toThrow(RangeError);
    expect(() => billingMonthFor("2026-12-01", 29)).toThrow(RangeError);
    expect(() => billingMonthFor("not a date", 1)).toThrow(RangeError);
  });
});

describe("daysInResidence", () => {
  it("counts a full month with no dates, or dates outside it", () => {
    expect(daysInResidence({}, nov)).toBe(30);
    expect(daysInResidence({ admittedOn: "2026-01-01", dischargedOn: "2027-01-01" }, nov)).toBe(30);
  });

  it("counts from a mid-month admission, inclusive", () => {
    expect(daysInResidence({ admittedOn: "2026-11-15" }, nov)).toBe(16);
    expect(daysInResidence({ admittedOn: "2026-11-01" }, nov)).toBe(30);
    expect(daysInResidence({ admittedOn: "2026-11-30" }, nov)).toBe(1);
  });

  it("counts to a mid-month discharge, inclusive", () => {
    expect(daysInResidence({ dischargedOn: "2026-11-14" }, nov)).toBe(14);
    expect(daysInResidence({ dischargedOn: "2026-11-30" }, nov)).toBe(30);
  });

  it("counts one day when admitted and discharged on the same day", () => {
    expect(daysInResidence({ admittedOn: "2026-11-10", dischargedOn: "2026-11-10" }, nov)).toBe(1);
  });

  it("is 0 when the stay is entirely outside the month", () => {
    expect(daysInResidence({ admittedOn: "2026-12-01" }, nov)).toBe(0);
    expect(daysInResidence({ dischargedOn: "2026-10-31" }, nov)).toBe(0);
    expect(daysInResidence({ admittedOn: "2026-09-01", dischargedOn: "2026-10-31" }, nov)).toBe(0);
  });

  it("works in February of leap and non-leap years", () => {
    expect(daysInResidence({}, month(2028, 2))).toBe(29);
    expect(daysInResidence({}, month(2027, 2))).toBe(28);
    expect(daysInResidence({ admittedOn: "2028-02-20" }, month(2028, 2))).toBe(10);
  });

  it("works in a 31-day month", () => {
    expect(daysInResidence({}, month(2026, 12))).toBe(31);
  });
});

describe("monthlyChargeCents", () => {
  it("charges exactly the rate for a full month", () => {
    expect(monthlyChargeCents(654_321, 30, 30)).toBe(654_321);
    expect(monthlyChargeCents(999_999_999_999, 31, 31)).toBe(999_999_999_999);
  });

  it("charges nothing for 0 days", () => {
    expect(monthlyChargeCents(500_000, 0, 30)).toBe(0);
    expect(monthlyChargeCents(0, 10, 30)).toBe(0);
  });

  it("rounds half up", () => {
    // 10000 * 3 / 31 = 967.74...
    expect(monthlyChargeCents(10000, 3, 31)).toBe(968);
    // 5 * 1 / 2 = 2.5 rounds to 3
    expect(monthlyChargeCents(5, 1, 2)).toBe(3);
    // 1 * 1 / 3 = 0.33 rounds to 0
    expect(monthlyChargeCents(1, 1, 3)).toBe(0);
    // 100 * 1 / 8 = 12.5 rounds to 13
    expect(monthlyChargeCents(100, 1, 8)).toBe(13);
  });

  it("stays exact with 12-digit rates", () => {
    expect(monthlyChargeCents(999_999_999_999, 15, 30)).toBe(500_000_000_000);
  });

  it("refuses bad input", () => {
    expect(() => monthlyChargeCents(1.5, 1, 30)).toThrow(RangeError);
    expect(() => monthlyChargeCents(-1, 1, 30)).toThrow(RangeError);
    expect(() => monthlyChargeCents(100, 31, 30)).toThrow(RangeError);
    expect(() => monthlyChargeCents(100, 1, 0)).toThrow(RangeError);
  });
});

describe("monthlyLine", () => {
  it("names a full month", () => {
    expect(monthlyLine({ rateCents: 600_000, details: {}, month: nov })).toEqual({
      name: "November 2026 accommodation",
      unitPriceCents: 600_000,
      quantity: 1,
    });
    expect(
      monthlyLine({ rateCents: 600_000, label: "Room and care", details: {}, month: nov })?.name,
    ).toBe("Room and care – November 2026");
  });

  it("prorates and names part of a month", () => {
    expect(
      monthlyLine({
        rateCents: 300_000,
        label: "Room and care",
        details: { dischargedOn: "2026-11-14" },
        month: nov,
      }),
    ).toEqual({ name: "Room and care – 1–14 Nov 2026", unitPriceCents: 140_000, quantity: 1 });
    expect(
      monthlyLine({ rateCents: 300_000, details: { admittedOn: "2026-11-15" }, month: nov }),
    ).toEqual({ name: "Accommodation – 15–30 Nov 2026", unitPriceCents: 160_000, quantity: 1 });
  });

  it("names a single day and rounds the price", () => {
    const line = monthlyLine({
      rateCents: 10000,
      details: { admittedOn: "2026-12-29", dischargedOn: "2026-12-31" },
      month: month(2026, 12),
    });
    expect(line).toEqual({
      name: "Accommodation – 29–31 Dec 2026",
      unitPriceCents: 968,
      quantity: 1,
    });
  });

  it("is null when the stay misses the month", () => {
    expect(
      monthlyLine({ rateCents: 1, details: { admittedOn: "2026-12-01" }, month: nov }),
    ).toBeNull();
  });

  it("uses a full leap February", () => {
    expect(monthlyLine({ rateCents: 280_000, details: {}, month: month(2028, 2) })?.name).toBe(
      "February 2028 accommodation",
    );
  });
});
