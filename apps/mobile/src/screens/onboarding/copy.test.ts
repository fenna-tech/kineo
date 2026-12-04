import { describe, expect, it } from "vitest";
import { ordinal, payerLabel } from "./copy";

describe("onboarding copy", () => {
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
