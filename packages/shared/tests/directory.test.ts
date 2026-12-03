import { describe, expect, it } from "vitest";
import {
  familyContact,
  initials,
  isDischarged,
  nextDraftDate,
  patientColumns,
  type ProfileDetails,
} from "../src/index";

const contact = (id: string, extra: Record<string, unknown> = {}) => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name: `Contact ${id}`,
  ...extra,
});
const withDetails = (profileDetails: ProfileDetails) => ({ profileDetails });

describe("patientColumns", () => {
  it("gives a physio clinic name, last visit, reason, contact and a funding chip", () => {
    expect(patientColumns(["reason", "child_parents", "contact", "custom"], "per_visit")).toEqual([
      "name",
      "lastVisit",
      "reason",
      "contact",
      "funding",
    ]);
  });

  it("gives a care home room, wing, admitted, funding source, family and next invoice", () => {
    expect(
      patientColumns(["room", "stay_dates", "funding_source", "contacts", "custom"], "monthly"),
    ).toEqual(["name", "room", "wing", "admitted", "fundingSource", "family", "nextInvoice"]);
  });

  it("shows only name and funding when there are no groups", () => {
    expect(patientColumns([], "fortnightly")).toEqual(["name", "lastVisit", "funding"]);
  });
});

describe("isDischarged", () => {
  it("is false without a discharge date", () => {
    expect(isDischarged(withDetails({}), "2026-12-03")).toBe(false);
  });
  it("is true only when the date is before today", () => {
    expect(isDischarged(withDetails({ dischargedOn: "2026-12-02" }), "2026-12-03")).toBe(true);
    expect(isDischarged(withDetails({ dischargedOn: "2026-12-03" }), "2026-12-03")).toBe(false);
    expect(isDischarged(withDetails({ dischargedOn: "2027-01-01" }), "2026-12-03")).toBe(false);
  });
});

describe("familyContact", () => {
  it("is null with no contacts", () => {
    expect(familyContact(withDetails({}))).toBeNull();
    expect(familyContact(withDetails({ contacts: [] }))).toBeNull();
  });
  it("prefers POA, then the billed contact, then the first", () => {
    const a = contact("1");
    const b = contact("2", { billTo: true });
    const c = contact("3", { poa: true });
    expect(familyContact(withDetails({ contacts: [a, b, c] }))?.name).toBe("Contact 3");
    expect(familyContact(withDetails({ contacts: [a, b] }))?.name).toBe("Contact 2");
    expect(familyContact(withDetails({ contacts: [a] }))?.name).toBe("Contact 1");
  });
});

describe("initials", () => {
  it("uses the first and last word", () => {
    expect(initials("Maya Okafor")).toBe("MO");
    expect(initials("  ana  maria  de la cruz ")).toBe("AC");
  });
  it("handles one word and empty names", () => {
    expect(initials("Cher")).toBe("C");
    expect(initials("   ")).toBe("");
  });
});

describe("nextDraftDate", () => {
  it("is this month when the draft day is still ahead", () => {
    expect(nextDraftDate("2026-12-03", 15)).toBe("2026-12-15");
  });
  it("is next month once the draft day has come", () => {
    expect(nextDraftDate("2026-12-03", 1)).toBe("2027-01-01");
    expect(nextDraftDate("2026-11-15", 15)).toBe("2026-12-15");
  });
  it("rolls over the year", () => {
    expect(nextDraftDate("2026-12-31", 28)).toBe("2027-01-28");
  });
  it("rejects bad input", () => {
    expect(() => nextDraftDate("2026-12-03", 29)).toThrow(RangeError);
    expect(() => nextDraftDate("nope", 1)).toThrow(RangeError);
  });
});
