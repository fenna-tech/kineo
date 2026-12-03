import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  PRACTICE_PROFILES,
  PRACTICE_TYPES,
  needsOnboarding,
  noteTemplateSchema,
  noteTemplateSectionSchema,
  noteTemplateSectionsSchema,
  personCopy,
  personWords,
  practiceSettingsSchema,
  patientSchema,
  profileDetailsSchema,
  resolvedFieldGroups,
  resolvedPersonTerm,
  sectionsToNoteText,
  visitSchema,
  visitSectionsSchema,
} from "../src";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = "2026-11-01T10:00:00.000Z";
const section = (id: string) => ({ id, label: id, kind: "text" });

describe("practice profiles", () => {
  it("defines the default values for each profile", () => {
    expect(PRACTICE_PROFILES.physio).toMatchObject({
      label: "Physio or rehab clinic",
      personTerm: "patient",
      fieldGroups: ["reason", "child_parents", "contact", "custom"],
      billingPayers: ["patient", "funder"],
      invoiceFrequency: "per_visit",
    });
    expect(PRACTICE_PROFILES.care_home).toMatchObject({
      label: "Care home",
      personTerm: "resident",
      fieldGroups: ["room", "stay_dates", "funding_source", "contacts", "custom"],
      billingPayers: ["family", "funder", "facility"],
      invoiceFrequency: "monthly",
    });
    expect(PRACTICE_PROFILES.support_worker).toMatchObject({
      label: "Support worker",
      personTerm: "client",
      fieldGroups: ["reason", "contact", "contacts", "custom"],
      billingPayers: ["patient", "family", "funder"],
      invoiceFrequency: "fortnightly",
    });
  });

  it("resolves the explicit value or the profile default", () => {
    expect(resolvedPersonTerm({ practiceType: "care_home", personTerm: null })).toBe("resident");
    expect(resolvedPersonTerm({ practiceType: "care_home", personTerm: "client" })).toBe("client");
    expect(resolvedFieldGroups({ practiceType: "physio", patientFieldGroups: null })).toEqual(
      PRACTICE_PROFILES.physio.fieldGroups,
    );
    expect(resolvedFieldGroups({ practiceType: "physio", patientFieldGroups: ["room"] })).toEqual([
      "room",
    ]);
    expect(resolvedFieldGroups({ practiceType: "physio", patientFieldGroups: [] })).toEqual([]);
  });

  it("needs onboarding only for a new, empty account", () => {
    expect(needsOnboarding({ onboardedAt: null, patientCount: 0 })).toBe(true);
    expect(needsOnboarding({ onboardedAt: null, patientCount: 1 })).toBe(false);
    expect(needsOnboarding({ onboardedAt: now, patientCount: 0 })).toBe(false);
  });

  it("links each profile to its built-in templates", () => {
    for (const type of PRACTICE_TYPES) {
      expect(PRACTICE_PROFILES[type].templates).toBe(BUILT_IN_TEMPLATES[type]);
    }
  });
});

describe("person terms", () => {
  it("returns the four forms", () => {
    expect(personWords("resident")).toEqual({
      singular: "resident",
      plural: "residents",
      Singular: "Resident",
      Plural: "Residents",
    });
    expect(personWords("client").Plural).toBe("Clients");
    expect(personWords("patient").singular).toBe("patient");
  });

  it("fills copy placeholders", () => {
    expect(personCopy("resident", "New {Singular}")).toBe("New Resident");
    expect(personCopy("client", "Who are you seeing? Search {plural}, {plural}")).toBe(
      "Who are you seeing? Search clients, clients",
    );
    expect(personCopy("patient", "No placeholders")).toBe("No placeholders");
  });
});

describe("profileDetailsSchema", () => {
  const contact = { id: uuid(1), name: "Sam Example" };

  it("accepts an empty object and a full one", () => {
    expect(profileDetailsSchema.safeParse({}).success).toBe(true);
    expect(
      profileDetailsSchema.safeParse({
        room: "12B",
        wing: "East",
        admittedOn: "2026-10-01",
        dischargedOn: "2026-10-01",
        stay: "respite",
        careLevel: "Level 2",
        dateOfBirth: "1940-02-29",
        fundingSource: "Private",
        monthlyRateCents: 0,
        monthlyRateLabel: "Room and care",
        contacts: [
          {
            ...contact,
            relationship: "Daughter",
            phone: "555-0100",
            email: "",
            poa: true,
            billTo: true,
          },
          { id: uuid(2), name: "Alex Example", email: "alex@example.com", billTo: false },
        ],
      }).success,
    ).toBe(true);
  });

  it("refuses unknown keys, also inside contacts", () => {
    expect(profileDetailsSchema.safeParse({ colour: "red" }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ contacts: [{ ...contact, extra: 1 }] }).success).toBe(
      false,
    );
  });

  it("refuses values that are too long", () => {
    expect(profileDetailsSchema.safeParse({ room: "x".repeat(21) }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ wing: "x".repeat(41) }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ careLevel: "x".repeat(61) }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ fundingSource: "x".repeat(201) }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ monthlyRateLabel: "x".repeat(81) }).success).toBe(
      false,
    );
    expect(profileDetailsSchema.safeParse({ room: "x".repeat(20) }).success).toBe(true);
  });

  it("refuses a bad stay, bad dates and an early discharge with plain copy", () => {
    expect(profileDetailsSchema.safeParse({ stay: "holiday" }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ admittedOn: "2026-13-01" }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ dateOfBirth: "tomorrow" }).success).toBe(false);
    const result = profileDetailsSchema.safeParse({
      admittedOn: "2026-10-05",
      dischargedOn: "2026-10-04",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      "Discharge date can't be before the admission date.",
    );
  });

  it("checks the monthly rate", () => {
    expect(profileDetailsSchema.safeParse({ monthlyRateCents: -1 }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ monthlyRateCents: 10.5 }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ monthlyRateCents: 999_999_999_999 }).success).toBe(
      true,
    );
    expect(profileDetailsSchema.safeParse({ monthlyRateCents: 1_000_000_000_000 }).success).toBe(
      false,
    );
  });

  it("checks contacts", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ id: uuid(i + 1), name: `Contact ${i}` }));
    expect(profileDetailsSchema.safeParse({ contacts: many.slice(0, 6) }).success).toBe(true);
    expect(profileDetailsSchema.safeParse({ contacts: many }).success).toBe(false);
    expect(profileDetailsSchema.safeParse({ contacts: [{ ...contact, name: "  " }] }).success).toBe(
      false,
    );
    expect(
      profileDetailsSchema.safeParse({ contacts: [{ ...contact, name: "x".repeat(201) }] }).success,
    ).toBe(false);
    expect(
      profileDetailsSchema.safeParse({ contacts: [{ ...contact, email: "nope" }] }).success,
    ).toBe(false);
    expect(
      profileDetailsSchema.safeParse({
        contacts: [{ ...contact, email: `${"a".repeat(250)}@b.co` }],
      }).success,
    ).toBe(false);
    expect(profileDetailsSchema.safeParse({ contacts: [{ id: "abc", name: "Sam" }] }).success).toBe(
      false,
    );
  });

  it("refuses duplicate ids and two bill-to contacts without echoing values", () => {
    const duplicate = profileDetailsSchema.safeParse({
      contacts: [contact, { ...contact, name: "Other Person" }],
    });
    expect(duplicate.success).toBe(false);
    const twoBilled = profileDetailsSchema.safeParse({
      contacts: [
        { ...contact, billTo: true },
        { id: uuid(2), name: "Other Person", billTo: true },
      ],
    });
    expect(twoBilled.success).toBe(false);
    const messages = [duplicate, twoBilled].flatMap(
      (r) => r.error?.issues.map((i) => i.message) ?? [],
    );
    for (const message of messages) {
      expect(message).not.toContain("Sam Example");
      expect(message).not.toContain("Other Person");
    }
  });
});

describe("note templates", () => {
  it("passes every built-in template through its own schema", () => {
    for (const templates of Object.values(BUILT_IN_TEMPLATES)) {
      expect(templates.filter((t) => t.isDefault)).toHaveLength(1);
      templates.forEach((template, index) => {
        expect(template.position).toBe(index);
        expect(noteTemplateSectionsSchema.safeParse(template.sections).success).toBe(true);
        expect(
          noteTemplateSchema.safeParse({
            ...template,
            id: uuid(1),
            ownerId: "user_1",
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          }).success,
        ).toBe(true);
      });
    }
  });

  it("has the named built-ins", () => {
    expect(BUILT_IN_TEMPLATES.physio.map((t) => t.name)).toEqual(["SOAP note", "Treatment note"]);
    expect(BUILT_IN_TEMPLATES.physio[0]?.sections.map((s) => s.label)).toEqual([
      "Subjective",
      "Objective",
      "Assessment",
      "Plan",
    ]);
    expect(BUILT_IN_TEMPLATES.care_home.map((t) => t.name)).toEqual([
      "Daily care note",
      "Incident report",
    ]);
    expect(BUILT_IN_TEMPLATES.support_worker.map((t) => t.name)).toEqual(["Shift note"]);
    const shift = BUILT_IN_TEMPLATES.support_worker[0]?.sections.at(-1);
    expect(shift).toMatchObject({ label: "Mileage", hint: "Add kilometres as a line item" });
  });

  it("checks a section", () => {
    const ok = { id: "mood", label: "Mood", kind: "choice", options: ["Calm", "Low"] };
    expect(noteTemplateSectionSchema.safeParse(ok).success).toBe(true);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, id: "Mood" }).success).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, id: "" }).success).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, id: "a".repeat(41) }).success).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, label: " " }).success).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, label: "x".repeat(81) }).success).toBe(
      false,
    );
    expect(noteTemplateSectionSchema.safeParse({ ...ok, hint: "x".repeat(201) }).success).toBe(
      false,
    );
    expect(noteTemplateSectionSchema.safeParse({ ...ok, kind: "number" }).success).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });

  it("checks options by kind", () => {
    const base = { id: "x", label: "X" };
    expect(noteTemplateSectionSchema.safeParse({ ...base, kind: "text" }).success).toBe(true);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "text", options: ["a", "b"] }).success,
    ).toBe(false);
    expect(noteTemplateSectionSchema.safeParse({ ...base, kind: "choice" }).success).toBe(false);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "multi", options: ["a"] }).success,
    ).toBe(false);
    const nine = Array.from({ length: 9 }, (_, i) => `o${i}`);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "multi", options: nine.slice(0, 8) })
        .success,
    ).toBe(true);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "multi", options: nine }).success,
    ).toBe(false);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "choice", options: ["a", "a"] }).success,
    ).toBe(false);
    expect(
      noteTemplateSectionSchema.safeParse({ ...base, kind: "choice", options: ["a", " "] }).success,
    ).toBe(false);
    expect(
      noteTemplateSectionSchema.safeParse({
        ...base,
        kind: "choice",
        options: ["a", "b".repeat(41)],
      }).success,
    ).toBe(false);
  });

  it("checks the section list", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => section(`s${i}`));
    expect(noteTemplateSectionsSchema.safeParse(twelve).success).toBe(true);
    expect(noteTemplateSectionsSchema.safeParse([...twelve, section("s12")]).success).toBe(false);
    expect(noteTemplateSectionsSchema.safeParse([section("a"), section("a")]).success).toBe(false);
    expect(noteTemplateSectionsSchema.safeParse([]).success).toBe(true);
  });

  it("checks the template row", () => {
    const row = {
      id: uuid(1),
      ownerId: "user_1",
      name: "Mine",
      description: "",
      sections: [],
      isDefault: false,
      position: 0,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    expect(noteTemplateSchema.safeParse(row).success).toBe(true);
    expect(noteTemplateSchema.safeParse({ ...row, name: " " }).success).toBe(false);
    expect(noteTemplateSchema.safeParse({ ...row, name: "x".repeat(81) }).success).toBe(false);
    expect(noteTemplateSchema.safeParse({ ...row, description: "x".repeat(201) }).success).toBe(
      false,
    );
    expect(noteTemplateSchema.safeParse({ ...row, position: -1 }).success).toBe(false);
    expect(noteTemplateSchema.safeParse({ ...row, archivedAt: now }).success).toBe(true);
  });

  it("checks visit sections", () => {
    expect(visitSectionsSchema.safeParse(null).success).toBe(true);
    expect(visitSectionsSchema.safeParse({}).success).toBe(true);
    expect(visitSectionsSchema.safeParse({ a: "text", b: ["x", "y"] }).success).toBe(true);
    expect(visitSectionsSchema.safeParse({ a: "x".repeat(10000) }).success).toBe(true);
    expect(visitSectionsSchema.safeParse({ a: "x".repeat(10001) }).success).toBe(false);
    expect(visitSectionsSchema.safeParse({ a: Array(9).fill("x") }).success).toBe(false);
    expect(visitSectionsSchema.safeParse({ a: ["x".repeat(41)] }).success).toBe(false);
    expect(visitSectionsSchema.safeParse({ a: 1 }).success).toBe(false);
    const thirteen = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`k${i}`, "v"]));
    expect(visitSectionsSchema.safeParse(thirteen).success).toBe(false);
  });
});

describe("sectionsToNoteText", () => {
  const care = BUILT_IN_TEMPLATES.care_home[0]!;

  it("writes Label: value lines in template order and skips empty sections", () => {
    expect(
      sectionsToNoteText(
        {
          notes: "Slept well.",
          mood: "Settled",
          "care-tasks": ["Bathing", "Dressing"],
          meals: "  ",
          mobility: "",
        },
        care,
      ),
    ).toBe("Mood: Settled\nCare tasks: Bathing, Dressing\nNotes: Slept well.");
  });

  it("returns an empty string for no sections and ignores unknown keys", () => {
    expect(sectionsToNoteText(null, care)).toBe("");
    expect(sectionsToNoteText({}, care)).toBe("");
    expect(sectionsToNoteText({ other: "x" }, care)).toBe("");
    expect(sectionsToNoteText({ "care-tasks": [] }, care)).toBe("");
  });
});

describe("model defaults", () => {
  it("parses old rows with the new defaults", () => {
    const settings = practiceSettingsSchema.parse({
      ownerId: "user_1",
      defaultTaxRateBasisPoints: 500,
      invoiceNumberFormat: {
        order: ["prefix", "year", "month", "number"],
        shown: { prefix: true, year: true, month: false },
        separator: "-",
        digits: 4,
        prefix: "INV",
      },
      invoiceNumberStart: 1,
      updatedAt: now,
    });
    expect(settings).toMatchObject({
      practiceType: "physio",
      personTerm: null,
      patientFieldGroups: null,
      billingPayers: ["patient"],
      invoiceFrequency: "per_visit",
      draftDay: 1,
      onboardedAt: null,
    });
  });

  it("refuses bad settings", () => {
    const base = {
      ownerId: "user_1",
      defaultTaxRateBasisPoints: 0,
      invoiceNumberFormat: {
        order: ["prefix", "year", "month", "number"],
        shown: { prefix: false, year: false, month: false },
        separator: "-",
        digits: 4,
        prefix: "",
      },
      invoiceNumberStart: 1,
      updatedAt: now,
    };
    expect(practiceSettingsSchema.safeParse({ ...base, draftDay: 0 }).success).toBe(false);
    expect(practiceSettingsSchema.safeParse({ ...base, draftDay: 29 }).success).toBe(false);
    expect(practiceSettingsSchema.safeParse({ ...base, billingPayers: [] }).success).toBe(false);
    expect(
      practiceSettingsSchema.safeParse({ ...base, billingPayers: ["patient", "patient"] }).success,
    ).toBe(false);
    expect(
      practiceSettingsSchema.safeParse({ ...base, patientFieldGroups: ["room", "room"] }).success,
    ).toBe(false);
  });

  it("defaults patient profile details and visit template fields", () => {
    const patient = patientSchema.parse({
      id: uuid(1),
      ownerId: "user_1",
      fullName: "Test Person",
      reasonForVisit: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(patient.profileDetails).toEqual({});
    const visit = visitSchema.parse({
      id: uuid(2),
      ownerId: "user_1",
      patientId: uuid(1),
      visitDate: "2026-11-01",
      note: "",
      noteEditedAt: now,
      invoiceId: null,
      createdAt: now,
      updatedAt: now,
    });
    expect(visit.templateId).toBeNull();
    expect(visit.sections).toBeNull();
  });
});

describe("matches the server's case rules", () => {
  it("refuses options that differ only by case or spaces", () => {
    expect(
      noteTemplateSectionSchema.safeParse({
        id: "mood",
        label: "Mood",
        kind: "choice",
        options: ["Calm", " calm"],
      }).success,
    ).toBe(false);
  });

  it("refuses contact ids that differ only by case", () => {
    const id = "0000000a-0000-4000-8000-000000000001";
    expect(
      profileDetailsSchema.safeParse({
        contacts: [
          { id, name: "Alex Example" },
          { id: id.toUpperCase(), name: "Sam Example" },
        ],
      }).success,
    ).toBe(false);
  });

  it("only takes section ids as visit section keys", () => {
    expect(visitSectionsSchema.safeParse({ notes: "Settled." }).success).toBe(true);
    expect(visitSectionsSchema.safeParse({ "Not An Id": "x" }).success).toBe(false);
  });
});
