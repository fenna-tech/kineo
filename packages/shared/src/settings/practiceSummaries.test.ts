import { describe, expect, it } from "vitest";
import type { NoteTemplate } from "../practice/templates";
import {
  noteTemplatesSummary,
  practiceProfileSummary,
  sectionCountLabel,
} from "./practiceSummaries";

const NOW = "2026-11-12T17:00:00.000Z";

function template(overrides: Partial<NoteTemplate> = {}): NoteTemplate {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    ownerId: "owner_test",
    name: "SOAP note",
    description: "",
    sections: [],
    isDefault: false,
    position: 0,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe("practiceProfileSummary", () => {
  it("names the word for people and counts the fields", () => {
    expect(practiceProfileSummary({})).toBe("Patients · 3 fields");
    expect(practiceProfileSummary({ personTerm: "resident", patientFieldGroups: ["room"] })).toBe(
      "Residents · 1 field",
    );
  });

  it("counts the practice's own fields", () => {
    expect(
      practiceProfileSummary({
        patientFieldGroups: ["custom"],
        customFields: [
          {
            id: "00000000-0000-4000-8000-000000000001",
            label: "Health card",
            showOnInvoice: false,
          },
        ],
      }),
    ).toBe("Patients · 1 field");
  });
});

describe("noteTemplatesSummary", () => {
  it("names the default template", () => {
    expect(
      noteTemplatesSummary([template({ name: "Treatment note" }), template({ isDefault: true })]),
    ).toBe("SOAP note · default");
  });

  it("counts the templates when none is the default", () => {
    expect(noteTemplatesSummary([template()])).toBe("1 template");
    expect(noteTemplatesSummary([template(), template()])).toBe("2 templates");
  });

  it("leaves archived templates out", () => {
    expect(noteTemplatesSummary([template({ isDefault: true, archivedAt: NOW })])).toBe(
      "No templates",
    );
    expect(noteTemplatesSummary([])).toBe("No templates");
  });
});

describe("sectionCountLabel", () => {
  it("says section or sections", () => {
    expect(sectionCountLabel(1)).toBe("1 section");
    expect(sectionCountLabel(4)).toBe("4 sections");
  });
});
