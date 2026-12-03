import { describe, expect, it } from "vitest";
import { ordinal, payerLabel, typeChanges, typeSummary } from "./copy";

describe("onboarding copy", () => {
  it("summarises each kind of practice in three parts", () => {
    expect(typeSummary("physio")).toBe("Patients · visit notes · per-visit invoices");
    expect(typeSummary("care_home")).toBe("Residents · daily care notes · monthly invoices");
    expect(typeSummary("support_worker")).toBe("Clients · shift notes · fortnightly invoices");
  });

  it("says what a kind of practice changes, from its profile", () => {
    expect(typeChanges("care_home")).toBe(
      "Residents get room, admission date, funding source, family or POA contact and your own fields. Notes start from the daily care note template.",
    );
    expect(typeChanges("physio")).toBe(
      "Patients get reason for visit, parent details for children, contact details and your own fields. Notes start from the SOAP note template.",
    );
  });

  it("calls the patient payer by the practice's word", () => {
    expect(payerLabel("patient", "resident")).toBe("Resident");
    expect(payerLabel("patient", "patient")).toBe("Patient");
    expect(payerLabel("family", "client")).toBe("Family or POA");
    expect(payerLabel("funder", "client")).toBe("Agency or funder");
    expect(payerLabel("facility", "client")).toBe("Facility");
  });

  it("writes ordinals, including the teens", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 28].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "28th",
    ]);
  });
});
