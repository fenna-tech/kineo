import { describe, expect, it } from "vitest";
import {
  emptyProfileDetails,
  profileDetailsDraftOf,
  profileDetailsErrors,
  profileDetailsOf,
} from "./ProfileDetailsFields";

const contactId = "5eed0000-0000-4000-8000-000000000901";

describe("profile details form helpers", () => {
  it("leaves blank fields out", () => {
    expect(profileDetailsOf(emptyProfileDetails())).toEqual({});
  });

  it("round-trips saved details and keeps the monthly rate the form doesn't show", () => {
    const saved = {
      room: "18",
      stay: "respite" as const,
      monthlyRateCents: 650000,
      contacts: [{ id: contactId, name: "Claire Clarke", poa: true }],
    };
    expect(profileDetailsOf(profileDetailsDraftOf(saved), saved)).toEqual(saved);
  });

  it("drops a field that was cleared", () => {
    const draft = { ...profileDetailsDraftOf({ room: "18", wing: "West" }), room: " " };
    expect(profileDetailsOf(draft, { room: "18", wing: "West" })).toEqual({ wing: "West" });
  });

  it("reports the schema's messages by field", () => {
    const errors = profileDetailsErrors({
      admittedOn: "2026-12-05",
      dischargedOn: "2026-12-01",
      contacts: [{ id: contactId, name: "", email: "nope" }],
    });
    expect(errors["dischargedOn"]).toBe("Discharge date can't be before the admission date.");
    expect(errors["contacts.0.name"]).toBe("Enter a name for the contact.");
    expect(errors["contacts.0.email"]).toBe("Enter an email like name@example.com.");
  });

  it("allows only one contact to be billed", () => {
    const other = "5eed0000-0000-4000-8000-000000000902";
    const errors = profileDetailsErrors({
      contacts: [
        { id: contactId, name: "A", billTo: true },
        { id: other, name: "B", billTo: true },
      ],
    });
    expect(errors["contacts"]).toBe("Only one contact can be billed.");
  });
});
