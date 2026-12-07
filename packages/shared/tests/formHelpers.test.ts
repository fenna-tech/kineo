import { describe, expect, it } from "vitest";
import {
  ageOn,
  newestVisitFirst,
  patientDetailsErrorRow,
  practiceProfileDraftOf,
  samePracticeProfileDraft,
  withoutError,
  writtenSections,
} from "../src/index";

// Made-up test data only.

describe("patientDetailsErrorRow", () => {
  it("points at the first blank row, else the first repeated label", () => {
    expect(
      patientDetailsErrorRow(
        [
          ["a", "1"],
          ["", "2"],
        ],
        "x",
      ),
    ).toBe(1);
    expect(
      patientDetailsErrorRow(
        [
          ["Room", "1"],
          ["room ", "2"],
        ],
        "x",
      ),
    ).toBe(1);
    expect(patientDetailsErrorRow([["a", "1"]], "x")).toBe(0);
    expect(patientDetailsErrorRow([["", "1"]], undefined)).toBeNull();
  });

  it("points at the first row longer than its column's limit", () => {
    expect(
      patientDetailsErrorRow(
        [
          ["Room", "1"],
          ["Bed", "12345"],
          ["Floor", "1"],
        ],
        "x",
        [80, 4],
      ),
    ).toBe(1);
    expect(patientDetailsErrorRow([[" ab "], ["abc"]], "x", [2])).toBe(1);
  });
});

describe("withoutError", () => {
  it("clears only the edited field, keeping the same object when nothing changes", () => {
    const errors = { email: "Bad", phone: "Missing" };
    expect(withoutError(errors, "email")).toEqual({ phone: "Missing" });
    expect(withoutError(errors, "fullName")).toBe(errors);
  });
});

describe("ageOn", () => {
  it("counts a birthday only once it has passed", () => {
    expect(ageOn("2000-06-15", "2026-06-14")).toBe(25);
    expect(ageOn("2000-06-15", "2026-06-15")).toBe(26);
  });
});

describe("writtenSections", () => {
  it("keeps only text with content, a choice, or ticked options", () => {
    const template = {
      sections: [
        { id: "a", label: "A", kind: "text" as const },
        { id: "b", label: "B", kind: "text" as const },
        { id: "c", label: "C", kind: "multi" as const, options: ["x"] },
      ],
    };
    expect(writtenSections(template, { a: "Note", b: "  ", c: [] })).toEqual({ a: "Note" });
  });
});

describe("newestVisitFirst", () => {
  it("sorts by visit date, then by creation time, newest first", () => {
    const visit = (visitDate: string, createdAt: string) => ({ visitDate, createdAt });
    const sorted = [
      visit("2026-11-01", "2026-11-01T09:00:00Z"),
      visit("2026-11-02", "2026-11-02T09:00:00Z"),
      visit("2026-11-01", "2026-11-01T10:00:00Z"),
    ].toSorted(newestVisitFirst);
    expect(sorted.map((v) => v.createdAt)).toEqual([
      "2026-11-02T09:00:00Z",
      "2026-11-01T10:00:00Z",
      "2026-11-01T09:00:00Z",
    ]);
  });
});

describe("practice profile draft", () => {
  it("leaves out custom and ignores the order of groups and payers", () => {
    const draft = practiceProfileDraftOf({
      personTerm: null,
      patientFieldGroups: ["contact", "reason"],
      customFields: [],
      billingPayers: ["patient", "funder"],
      invoiceFrequency: "monthly",
    });
    expect(draft.personTerm).toBe("patient");
    expect(draft.fieldGroups).not.toContain("custom");
    const reordered = {
      ...draft,
      fieldGroups: draft.fieldGroups.toReversed(),
      billingPayers: draft.billingPayers.toReversed(),
    };
    expect(samePracticeProfileDraft(draft, reordered)).toBe(true);
    expect(samePracticeProfileDraft(draft, { ...draft, invoiceFrequency: "per_visit" })).toBe(
      false,
    );
  });
});
