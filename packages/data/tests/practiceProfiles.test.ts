import { BUILT_IN_TEMPLATES, DEFAULT_INVOICE_NUMBER_FORMAT, NoteRuleError } from "@kineo/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { PracticeWriter, RowError, WriteError } from "../src";
import { toNoteTemplate, toPatient, toSettings, toVisit } from "../src/mappers";
import { ownRowId } from "../src/ownRowId";
import type {
  InvoiceLineRow,
  InvoiceRow,
  NoteTemplateRow,
  PatientRow,
  PracticeSettingsRow,
  VisitRow,
} from "../src/schema";
import { SENDER_PROFILE, testDatabase } from "./sqlite";

const OWNER = "user_test";
const NOW = "2026-12-03T10:00:00.000Z";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("mapping rows from before the profile columns", () => {
  it("reads old patient, visit and settings rows as the defaults", () => {
    const patient = toPatient({
      id: uuid(900),
      owner_id: OWNER,
      full_name: "Sky Example",
      created_at: NOW,
      updated_at: NOW,
      profile_details: null,
    } as PatientRow);
    expect(patient.profileDetails).toEqual({});

    const visit = toVisit({
      id: uuid(901),
      owner_id: OWNER,
      patient_id: uuid(900),
      visit_date: "2026-11-12",
      note: "Old note",
      note_edited_at: NOW,
      created_at: NOW,
      updated_at: NOW,
      template_id: null,
      sections: null,
    } as VisitRow);
    expect(visit).toMatchObject({ templateId: null, sections: null });

    const settings = toSettings({ owner_id: OWNER } as PracticeSettingsRow, OWNER, NOW);
    expect(settings).toMatchObject({
      personTerm: null,
      customPersonTerm: null,
      patientFieldGroups: null,
      customFields: [],
      billingPayers: ["patient"],
      invoiceFrequency: "per_visit",
      draftDay: 1,
      onboardedAt: null,
    });
    expect(toSettings(undefined, OWNER, NOW).customFields).toEqual([]);
  });

  it("reads new rows, with snake_case keys inside the JSON", () => {
    const patient = toPatient({
      id: uuid(900),
      owner_id: OWNER,
      full_name: "Sky Example",
      created_at: NOW,
      updated_at: NOW,
      profile_details: JSON.stringify({
        room: "12",
        admitted_on: "2026-10-01",
        monthly_rate_cents: 450_000,
        contacts: [{ id: uuid(5), name: "Pat Sample", bill_to: true }],
      }),
    } as PatientRow);
    expect(patient.profileDetails).toEqual({
      room: "12",
      admittedOn: "2026-10-01",
      monthlyRateCents: 450_000,
      contacts: [{ id: uuid(5), name: "Pat Sample", billTo: true }],
    });
    const settings = toSettings(
      {
        owner_id: OWNER,
        person_term: "resident",
        person_term_singular: "member",
        person_term_plural: "members",
        patient_field_groups: '["room","contacts"]',
        custom_fields: `[{"id":"${uuid(6)}","label":"Health card","show_on_invoice":true}]`,
        billing_payers: '["family","facility"]',
        invoice_frequency: "monthly",
        draft_day: 5,
        onboarded_at: "2026-12-01 09:00:00+00",
      } as PracticeSettingsRow,
      OWNER,
      NOW,
    );
    expect(settings).toMatchObject({
      personTerm: "resident",
      customPersonTerm: { singular: "member", plural: "members" },
      patientFieldGroups: ["room", "contacts"],
      customFields: [{ id: uuid(6), label: "Health card", showOnInvoice: true }],
      billingPayers: ["family", "facility"],
      invoiceFrequency: "monthly",
      draftDay: 5,
      onboardedAt: "2026-12-01T09:00:00+00:00",
    });
  });

  it("throws a RowError that names only the table for bad JSON", () => {
    const bad = {
      id: uuid(900),
      owner_id: OWNER,
      full_name: "Sky Example",
      created_at: NOW,
      updated_at: NOW,
      profile_details: "{x",
    };
    expect(() => toPatient(bad as PatientRow)).toThrow(RowError);
    expect(() => toPatient(bad as PatientRow)).toThrow(/patients/);
    expect(() => toPatient(bad as PatientRow)).not.toThrow(/Sky/);
  });

  it("maps a note template row", () => {
    const template = toNoteTemplate({
      id: uuid(7),
      owner_id: OWNER,
      name: "Daily note",
      description: null,
      sections: '[{"id":"mood","label":"Mood","kind":"choice","options":["Calm","Low"]}]',
      is_default: 1,
      position: 2,
      archived_at: null,
      created_at: NOW,
      updated_at: NOW,
    } as NoteTemplateRow);
    expect(template).toMatchObject({ name: "Daily note", description: "", isDefault: true });
    expect(template.sections).toHaveLength(1);
    expect(() =>
      toNoteTemplate({
        id: uuid(7),
        owner_id: OWNER,
        name: "x",
        sections: "{}",
      } as NoteTemplateRow),
    ).toThrow(RowError);
  });
});

let store: ReturnType<typeof testDatabase>;
let clock: string;
let today: string;
let writer: PracticeWriter;

beforeEach(async () => {
  store = testDatabase();
  clock = NOW;
  today = "2026-12-03";
  let ids = 0;
  writer = new PracticeWriter(store.db, {
    ownerId: OWNER,
    now: () => clock,
    today: () => today,
    newId: () => uuid(++ids),
  });
  await writer.saveProfile(SENDER_PROFILE);
});

const settingsRow = () => store.rows<PracticeSettingsRow>("practice_settings")[0];
const profile = (
  overrides: Partial<Parameters<PracticeWriter["saveProfileSettings"]>[0]> = {},
) => ({
  personTerm: "resident" as const,
  patientFieldGroups: ["room", "stay_dates"] as const,
  billingPayers: ["family", "funder"] as const,
  invoiceFrequency: "monthly" as const,
  draftDay: 3,
  ...overrides,
});
const taxSettings = (rate: number) => ({
  defaultTaxRateBasisPoints: rate,
  invoiceNumberFormat: { ...DEFAULT_INVOICE_NUMBER_FORMAT, prefix: "CH" },
  invoiceNumberStart: 7,
  invoiceDateFormat: "month_day_year" as const,
});

describe("saveProfileSettings and saveSettings keep each other's columns", () => {
  it("a first profile save fills the number columns with defaults, never null", async () => {
    await writer.saveProfileSettings(profile());
    expect(settingsRow()).toMatchObject({
      id: ownRowId("practice_settings", OWNER),
      person_term: "resident",
      patient_field_groups: '["room","stay_dates"]',
      billing_payers: '["family","funder"]',
      invoice_frequency: "monthly",
      draft_day: 3,
      onboarded_at: null,
      default_tax_rate_basis_points: 0,
      invoice_number_digits: 4,
      invoice_number_start: 1,
    });
  });

  it("a first tax save fills the profile columns with defaults, never null", async () => {
    await writer.saveSettings(taxSettings(500));
    expect(settingsRow()).toMatchObject({
      custom_fields: "[]",
      billing_payers: '["patient"]',
      invoice_frequency: "per_visit",
      draft_day: 1,
      default_tax_rate_basis_points: 500,
    });
  });

  it("saving tax and numbers keeps the profile, and the other way round", async () => {
    await writer.saveProfileSettings(profile());
    await writer.saveSettings(taxSettings(500));
    expect(settingsRow()).toMatchObject({
      person_term: "resident",
      invoice_frequency: "monthly",
      draft_day: 3,
      default_tax_rate_basis_points: 500,
      invoice_number_prefix: "CH",
      invoice_number_start: 7,
    });
    await writer.saveProfileSettings(profile({ personTerm: "client", draftDay: 10 }));
    expect(settingsRow()).toMatchObject({
      person_term: "client",
      draft_day: 10,
      default_tax_rate_basis_points: 500,
      invoice_number_prefix: "CH",
      invoice_number_start: 7,
    });
    expect(store.rows("practice_settings")).toHaveLength(1);
  });

  it("refuses values that don't fit and writes nothing", async () => {
    await expect(writer.saveProfileSettings(profile({ draftDay: 29 }))).rejects.toThrow(WriteError);
    await expect(writer.saveProfileSettings(profile({ billingPayers: [] }))).rejects.toThrow(
      "Choose between one and four different payers.",
    );
    await expect(
      writer.saveProfileSettings(profile({ patientFieldGroups: ["room", "room"] })),
    ).rejects.toThrow(WriteError);
    const field = (label: string) => ({ id: uuid(70), label, showOnInvoice: false });
    await expect(
      writer.saveProfileSettings(
        profile({
          customFields: [field("Health card"), { ...field(" health CARD "), id: uuid(71) }],
        }),
      ),
    ).rejects.toThrow("Give each of your own fields its own name.");
    expect(store.rows("practice_settings")).toEqual([]);
  });

  it("stores no field groups as null and round-trips through the mapper", async () => {
    const saved = await writer.saveProfileSettings(profile({ patientFieldGroups: null }));
    expect(settingsRow()?.patient_field_groups).toBeNull();
    expect(toSettings(settingsRow(), OWNER, NOW)).toEqual({ ...saved, updatedAt: saved.updatedAt });
  });

  it("saves the practice's own fields with snake_case keys and keeps them when not given", async () => {
    const customFields = [{ id: uuid(70), label: "Health card", showOnInvoice: true }];
    const saved = await writer.saveProfileSettings(profile({ customFields }));
    expect(JSON.parse(settingsRow()?.custom_fields ?? "")).toEqual([
      { id: uuid(70), label: "Health card", show_on_invoice: true },
    ]);
    expect(toSettings(settingsRow(), OWNER, NOW)).toEqual(saved);
    await writer.saveProfileSettings(profile({ draftDay: 9 }));
    expect(toSettings(settingsRow(), OWNER, NOW).customFields).toEqual(customFields);
  });
});

describe("the practice's own word for people", () => {
  const members = { singular: "member", plural: "members" };

  it("saves both words, round-trips them and keeps them when not given", async () => {
    const saved = await writer.saveProfileSettings(
      profile({ customPersonTerm: { singular: " member ", plural: "members" } }),
    );
    expect(saved.customPersonTerm).toEqual(members);
    expect(settingsRow()).toMatchObject({
      person_term: "resident",
      person_term_singular: "member",
      person_term_plural: "members",
    });
    expect(toSettings(settingsRow(), OWNER, NOW)).toEqual(saved);
    await writer.saveProfileSettings(profile({ draftDay: 9 }));
    expect(toSettings(settingsRow(), OWNER, NOW).customPersonTerm).toEqual(members);
  });

  it("reads words the apps wouldn't accept as the built-in word", () => {
    const row = (singular: string, plural: string) =>
      toSettings(
        {
          owner_id: OWNER,
          person_term: "client",
          person_term_singular: singular,
          person_term_plural: plural,
        } as PracticeSettingsRow,
        OWNER,
        NOW,
      );
    expect(row("Type 1 patient", "Type 1 patients").customPersonTerm).toBeNull();
    expect(row("member", "members").customPersonTerm).toEqual(members);
  });

  it("clears both words when a built-in term is picked again", async () => {
    await writer.saveProfileSettings(profile({ customPersonTerm: members }));
    await writer.saveProfileSettings(profile({ personTerm: "client", customPersonTerm: null }));
    expect(settingsRow()).toMatchObject({
      person_term: "client",
      person_term_singular: null,
      person_term_plural: null,
    });
  });

  it("refuses an empty or overlong word and writes nothing", async () => {
    await expect(
      writer.saveProfileSettings(profile({ customPersonTerm: { singular: " ", plural: "x" } })),
    ).rejects.toThrow("Type a word of up to 30 letters for one person and for more than one.");
    await expect(
      writer.completeOnboarding(
        profile({ customPersonTerm: { singular: "member", plural: "m".repeat(31) } }),
      ),
    ).rejects.toThrow(WriteError);
    expect(store.rows("practice_settings")).toEqual([]);
  });
});

describe("completeOnboarding", () => {
  it("marks the practice set up and adds the built-in templates once", async () => {
    clock = "2026-12-03T11:00:00.000Z";
    const settings = await writer.completeOnboarding(profile());
    expect(settings.onboardedAt).toBe(clock);
    expect(settingsRow()?.onboarded_at).toBe(clock);
    const templates = store.rows<NoteTemplateRow>("note_templates").map(toNoteTemplate);
    expect(templates.map((t) => t.name)).toEqual(
      BUILT_IN_TEMPLATES.map((template) => template.name),
    );
    expect(templates.filter((t) => t.isDefault)).toHaveLength(1);

    await writer.completeOnboarding(profile({ personTerm: "patient" }));
    expect(store.rows("note_templates")).toHaveLength(BUILT_IN_TEMPLATES.length);
  });

  it("keeps the tax settings it finds", async () => {
    await writer.saveSettings(taxSettings(500));
    await writer.completeOnboarding(profile());
    expect(settingsRow()).toMatchObject({
      default_tax_rate_basis_points: 500,
      invoice_number_start: 7,
      person_term: "resident",
    });
  });
});

describe("patients and the profile details", () => {
  const person = { fullName: "Riley Sample", reasonForVisit: "" };

  it("needs email and phone while those fields show, with or without settings", async () => {
    await expect(writer.addPatient(person)).rejects.toThrow(WriteError);
    await writer.saveProfileSettings(profile({ patientFieldGroups: null }));
    await expect(writer.addPatient(person)).rejects.toThrow(WriteError);
    await writer.saveProfileSettings(profile({ patientFieldGroups: ["contact"] }));
    await expect(writer.addPatient(person)).rejects.toThrow(WriteError);
  });

  it("gives filled-in values a renamed practice field's name and invoice switch", async () => {
    const field = { id: uuid(70), label: "Health card", showOnInvoice: true };
    await writer.saveProfileSettings(profile({ customFields: [field] }));
    const added = await writer.addPatient({
      ...person,
      customDetails: [{ ...field, value: "1234" }],
    });
    await writer.saveProfileSettings(
      profile({ customFields: [{ ...field, label: "Health card number", showOnInvoice: false }] }),
    );
    const [row] = store.rows<PatientRow>("patients");
    expect(toPatient(row as PatientRow).customDetails).toEqual([
      { id: uuid(70), label: "Health card number", value: "1234", showOnInvoice: false },
    ]);
    expect(row?.id).toBe(added.id);
  });

  it("needs only a name without the email and phone fields", async () => {
    await writer.saveProfileSettings(profile());
    const added = await writer.addPatient({
      ...person,
      profileDetails: { room: "4", monthlyRateCents: 300_000 },
    });
    expect(added).toMatchObject({ detailsRequired: false, profileDetails: { room: "4" } });
    const [row] = store.rows<PatientRow>("patients");
    expect(row?.details_required).toBe(0);
    expect(JSON.parse(row?.profile_details ?? "")).toEqual({
      room: "4",
      monthly_rate_cents: 300_000,
    });
    expect(toPatient(row as PatientRow)).toEqual(added);
  });

  it("round-trips contacts and updates, keeping details when none are given", async () => {
    await writer.saveProfileSettings(profile());
    const added = await writer.addPatient({
      ...person,
      profileDetails: {
        admittedOn: "2026-10-01",
        contacts: [{ id: uuid(50), name: "Pat Sample", billTo: true }],
      },
    });
    expect(JSON.parse(store.rows<PatientRow>("patients")[0]?.profile_details ?? "")).toEqual({
      admitted_on: "2026-10-01",
      contacts: [{ id: uuid(50), name: "Pat Sample", bill_to: true }],
    });
    const renamed = await writer.updatePatient(added.id, {
      ...person,
      fullName: "Riley Sample Jr",
    });
    expect(renamed.profileDetails).toEqual(added.profileDetails);
    const changed = await writer.updatePatient(added.id, {
      ...person,
      profileDetails: { room: "9" },
    });
    expect(toPatient(store.rows<PatientRow>("patients")[0] as PatientRow)).toEqual(changed);
    expect(changed.profileDetails).toEqual({ room: "9" });
  });

  it("refuses bad details without echoing them", async () => {
    await writer.saveProfileSettings(profile());
    const error = await writer
      .addPatient({
        ...person,
        profileDetails: { admittedOn: "2026-10-05", dischargedOn: "2026-10-01" },
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WriteError);
    expect(String((error as Error).message)).not.toContain("Riley");
    await expect(
      writer.addPatient({ ...person, profileDetails: { monthlyRateCents: -1 } }),
    ).rejects.toThrow(WriteError);
    expect(store.rows("patients")).toEqual([]);
  });
});

const section = (id: string, label: string) => ({ id, label, kind: "text" as const });

describe("note templates", () => {
  it("adds in order, with one default at a time", async () => {
    const a = await writer.saveNoteTemplate({
      name: "A",
      description: "",
      sections: [section("one", "One")],
      isDefault: true,
    });
    const b = await writer.saveNoteTemplate({
      name: "B",
      description: "Second",
      sections: [],
      isDefault: true,
    });
    expect([a.position, b.position]).toEqual([0, 1]);
    const rows = store.rows<NoteTemplateRow>("note_templates").map(toNoteTemplate);
    expect(rows.filter((t) => t.isDefault).map((t) => t.name)).toEqual(["B"]);

    const edited = await writer.saveNoteTemplate({
      id: a.id,
      name: "A2",
      description: "",
      sections: [section("one", "One")],
      isDefault: true,
    });
    expect(edited).toMatchObject({ name: "A2", position: 0, isDefault: true });
    const after = store.rows<NoteTemplateRow>("note_templates").map(toNoteTemplate);
    expect(after.filter((t) => t.isDefault).map((t) => t.name)).toEqual(["A2"]);
  });

  it("refuses bad templates and unknown ids", async () => {
    await expect(
      writer.saveNoteTemplate({ name: " ", description: "", sections: [], isDefault: false }),
    ).rejects.toThrow("Give the template a name.");
    await expect(
      writer.saveNoteTemplate({
        id: uuid(99),
        name: "X",
        description: "",
        sections: [],
        isDefault: false,
      }),
    ).rejects.toThrow("That note template no longer exists.");
    expect(store.rows("note_templates")).toEqual([]);
  });

  it("archives and restores without ever deleting, dropping the default", async () => {
    const t = await writer.saveNoteTemplate({
      name: "A",
      description: "",
      sections: [],
      isDefault: true,
    });
    clock = "2026-12-03T12:00:00.000Z";
    const archived = await writer.archiveNoteTemplate(t.id);
    expect(archived).toMatchObject({ archivedAt: clock, isDefault: false });
    expect(store.rows("note_templates")).toHaveLength(1);
    expect(store.rows<NoteTemplateRow>("note_templates")[0]).toMatchObject({
      archived_at: clock,
      is_default: 0,
    });
    await expect(
      writer.saveNoteTemplate({
        id: t.id,
        name: "A",
        description: "",
        sections: [],
        isDefault: true,
      }),
    ).rejects.toThrow(WriteError);
    await writer.restoreNoteTemplate(t.id);
    expect(store.rows<NoteTemplateRow>("note_templates")[0]?.archived_at).toBeNull();
    await expect(writer.archiveNoteTemplate(uuid(99))).rejects.toThrow(WriteError);
  });

  it("moves a template and renumbers the rest", async () => {
    const make = (name: string) =>
      writer.saveNoteTemplate({ name, description: "", sections: [], isDefault: false });
    const [a, b, c] = [await make("A"), await make("B"), await make("C")];
    const moved = await writer.moveNoteTemplate(c.id, 0);
    expect(moved.map((t) => t.name)).toEqual(["C", "A", "B"]);
    expect(
      store
        .rows<NoteTemplateRow>("note_templates")
        .map(toNoteTemplate)
        .toSorted((x, y) => x.position - y.position)
        .map((t) => t.name),
    ).toEqual(["C", "A", "B"]);
    await writer.moveNoteTemplate(a.id, 99);
    expect(store.rows<NoteTemplateRow>("note_templates").find((r) => r.id === a.id)?.position).toBe(
      2,
    );
    expect(b.position).toBe(1);
    await expect(writer.moveNoteTemplate(a.id, -1)).rejects.toThrow(WriteError);
  });
});

describe("structured notes", () => {
  let patientId: string;
  let templateId: string;

  beforeEach(async () => {
    await writer.saveProfileSettings(profile({ patientFieldGroups: null }));
    patientId = (
      await writer.addPatient({
        fullName: "Sky Example",
        reasonForVisit: "",
        email: "sky@example.com",
        phone: "604-555-0100",
      })
    ).id;
    templateId = (
      await writer.saveNoteTemplate({
        name: "Daily",
        description: "",
        sections: [
          section("mood", "Mood"),
          { id: "tasks", label: "Tasks", kind: "multi", options: ["Bath", "Meds"] },
        ],
        isDefault: false,
      })
    ).id;
  });

  it("stores the sections and fills the plain note from them", async () => {
    const visit = await writer.saveVisit(patientId, "", undefined, [], {
      templateId,
      sections: { mood: "Settled", tasks: ["Bath", "Meds"] },
    });
    expect(visit).toMatchObject({
      templateId,
      note: "Mood: Settled\nTasks: Bath, Meds",
      sections: { mood: "Settled", tasks: ["Bath", "Meds"] },
    });
    const row = store.rows<VisitRow>("visits")[0] as VisitRow;
    expect(JSON.parse(row.sections ?? "")).toEqual({ mood: "Settled", tasks: ["Bath", "Meds"] });
    expect(toVisit(row)).toEqual(visit);
  });

  it("refuses empty sections, a missing template and sections from another template", async () => {
    await expect(
      writer.saveVisit(patientId, "", undefined, [], { templateId, sections: { mood: "  " } }),
    ).rejects.toThrow("Write a note before saving the visit.");
    await expect(
      writer.saveVisit(patientId, "", undefined, [], {
        templateId: uuid(99),
        sections: { mood: "Ok" },
      }),
    ).rejects.toThrow("That note template no longer exists.");
    await expect(
      writer.saveVisit(patientId, "", undefined, [], { templateId, sections: { other: "Ok" } }),
    ).rejects.toThrow(NoteRuleError);
    expect(store.rows("visits")).toEqual([]);
  });

  it("keeps plain notes as they were", async () => {
    const visit = await writer.saveVisit(patientId, "  Plain note ");
    expect(visit).toMatchObject({ note: "Plain note", templateId: null, sections: null });
    await expect(writer.saveVisit(patientId, "  ")).rejects.toThrow(NoteRuleError);
  });

  it("turns a structured note into a plain one when edited with addToNote or replaceNote", async () => {
    const make = () =>
      writer.saveVisit(patientId, "", undefined, [], { templateId, sections: { mood: "Settled" } });
    const first = await make();
    const added = await writer.addToNote(first.id, "More");
    expect(added).toMatchObject({ templateId: null, sections: null });
    expect(added.note).toContain("Mood: Settled");
    const second = await make();
    const replaced = await writer.replaceNote(second.id, "Plain now");
    expect(replaced).toMatchObject({ note: "Plain now", templateId: null, sections: null });
    for (const row of store.rows<VisitRow>("visits")) {
      expect(row.template_id).toBeNull();
      expect(row.sections).toBeNull();
    }
  });

  it("still refuses plain edits once paid, keeping the sections", async () => {
    const visit = await writer.saveVisit(patientId, "", undefined, [], {
      templateId,
      sections: { mood: "Settled" },
    });
    const invoice = await writer.createInvoice(patientId, [visit.id]);
    await writer.addFreeLine(invoice.id, { name: "Visit", unitPriceCents: 1000 });
    await writer.sendInvoice(invoice.id);
    await writer.recordPayment(invoice.id);
    await expect(writer.replaceNote(visit.id, "x")).rejects.toThrow(
      "This note is on a paid invoice and can't be changed.",
    );
    expect(store.rows<VisitRow>("visits")[0]).toMatchObject({ template_id: templateId });
  });

  it("rewrites sections, locks once paid, and restores them on Undo", async () => {
    const visit = await writer.saveVisit(patientId, "", undefined, [], {
      templateId,
      sections: { mood: "Settled" },
    });
    clock = "2026-12-03T12:00:00.000Z";
    const edited = await writer.saveVisitSections(visit.id, templateId, { mood: "Low" });
    expect(edited).toMatchObject({ note: "Mood: Low", noteEditedAt: clock });
    expect(toVisit(store.rows<VisitRow>("visits")[0] as VisitRow)).toEqual(edited);

    const removed = await writer.deleteVisit(visit.id);
    await writer.restoreVisit(removed);
    expect(toVisit(store.rows<VisitRow>("visits")[0] as VisitRow)).toMatchObject({
      templateId,
      sections: { mood: "Low" },
    });

    const invoice = await writer.createInvoice(patientId, [visit.id]);
    await writer.addFreeLine(invoice.id, { name: "Visit", unitPriceCents: 1000 });
    await writer.sendInvoice(invoice.id);
    await writer.saveVisitSections(visit.id, templateId, { mood: "Calm" });
    await writer.recordPayment(invoice.id);
    await expect(writer.saveVisitSections(visit.id, templateId, { mood: "Happy" })).rejects.toThrow(
      "This note is on a paid invoice and can't be changed.",
    );
    expect(toVisit(store.rows<VisitRow>("visits")[0] as VisitRow).sections).toEqual({
      mood: "Calm",
    });
  });
});

describe("addFreeLine", () => {
  it("copies a name and price with no price list link", async () => {
    await writer.saveProfileSettings(profile({ patientFieldGroups: null }));
    const patient = await writer.addPatient({
      fullName: "Sky Example",
      reasonForVisit: "",
      email: "sky@example.com",
      phone: "604-555-0100",
    });
    const visit = await writer.saveVisit(patient.id, "Note");
    const invoice = await writer.createInvoice(patient.id, [visit.id]);
    const line = await writer.addFreeLine(invoice.id, {
      name: " Mileage ",
      unitPriceCents: 250,
      quantity: 3,
    });
    expect(line).toMatchObject({ name: "Mileage", priceItemId: null, quantity: 3, position: 0 });
    await expect(writer.addFreeLine(invoice.id, { name: " ", unitPriceCents: 1 })).rejects.toThrow(
      "Give the line a name.",
    );
    await expect(writer.addFreeLine(invoice.id, { name: "X", unitPriceCents: -1 })).rejects.toThrow(
      "Enter a price of $0.00 or more.",
    );
  });
});

describe("runMonthlyInvoices", () => {
  const resident = (name: string, details: object) =>
    writer.addPatient({ fullName: name, reasonForVisit: "", profileDetails: details });
  const lines = () => store.rows<InvoiceLineRow>("invoice_lines");

  beforeEach(async () => {
    today = "2026-12-03";
    await writer.completeOnboarding(profile());
  });

  it("does nothing unless the practice invoices monthly", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000 });
    await writer.saveProfileSettings(profile({ invoiceFrequency: "per_visit" }));
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    expect(store.rows("invoices")).toEqual([]);
  });

  it("waits for the draft day", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000 });
    today = "2026-12-02";
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    today = "2026-12-03";
    expect(await writer.runMonthlyInvoices()).toHaveLength(1);
  });

  it("adds last month's line for each resident with a rate, prorating a partial stay", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000 });
    await resident("Blake Sample", { monthlyRateCents: 300_000, admittedOn: "2026-11-16" });
    await resident("Casey Sample", {});
    const touched = await writer.runMonthlyInvoices();
    expect(touched).toHaveLength(2);
    expect(touched.map((invoice) => invoice.status)).toEqual(["draft", "draft"]);
    expect(touched.map((invoice) => invoice.number)).toEqual([1, 2]);
    expect(
      lines()
        .map((line) => [line.name, line.unit_price_cents, line.quantity, line.price_item_id])
        .toSorted((a, b) => String(a[0]).localeCompare(String(b[0]))),
    ).toEqual([
      ["Accommodation – 16–30 Nov 2026", 150_000, 1, null],
      ["November 2026 accommodation", 300_000, 1, null],
    ]);
    expect(store.rows<InvoiceRow>("invoices").every((r) => r.bill_to_kind === "patient")).toBe(
      true,
    );
  });

  it("is idempotent on a second run", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000 });
    await writer.runMonthlyInvoices();
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    expect(lines()).toHaveLength(1);
    expect(store.rows("invoices")).toHaveLength(1);
  });

  it("adds nothing on a second run even if the line's name would now differ", async () => {
    const avery = await resident("Avery Sample", { monthlyRateCents: 300_000 });
    await writer.runMonthlyInvoices();
    expect(store.rows<InvoiceLineRow>("invoice_lines")[0]).toMatchObject({
      billing_month: "2026-11",
    });
    await writer.updatePatient(avery.id, {
      fullName: "Avery Sample",
      reasonForVisit: "",
      profileDetails: {
        monthlyRateCents: 300_000,
        monthlyRateLabel: "Room and board",
        dischargedOn: "2026-11-20",
      },
    });
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    expect(lines()).toHaveLength(1);
  });

  it("runs again after a cancelled invoice, but not after a sent one", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000 });
    const [invoice] = await writer.runMonthlyInvoices();
    await writer.sendInvoice(invoice?.id ?? "");
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    await writer.cancelInvoice(invoice?.id ?? "");
    const again = await writer.runMonthlyInvoices();
    expect(again).toHaveLength(1);
    expect(again[0]?.id).not.toBe(invoice?.id);
  });

  it("skips residents with no days in the month", async () => {
    await resident("Avery Sample", { monthlyRateCents: 300_000, admittedOn: "2026-12-01" });
    await resident("Blake Sample", {
      monthlyRateCents: 300_000,
      admittedOn: "2026-01-01",
      dischargedOn: "2026-10-31",
    });
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    expect(store.rows("invoices")).toEqual([]);
  });

  it("continues a resident's open draft instead of starting another", async () => {
    const avery = await resident("Avery Sample", { monthlyRateCents: 300_000 });
    const visit = await writer.saveVisit(avery.id, "Visit note");
    const draft = await writer.createInvoice(avery.id, [visit.id]);
    await writer.addFreeLine(draft.id, { name: "Other", unitPriceCents: 500 });
    const [touched] = await writer.runMonthlyInvoices();
    expect(touched?.id).toBe(draft.id);
    expect(store.rows("invoices")).toHaveLength(1);
    expect(
      lines()
        .toSorted((a, b) => (a.position ?? 0) - (b.position ?? 0))
        .map((line) => [line.name, line.position]),
    ).toEqual([
      ["Other", 0],
      ["November 2026 accommodation", 1],
    ]);
  });

  it("skips residents whose monthly rate is 0", async () => {
    await resident("Avery Sample", { monthlyRateCents: 0 });
    expect(await writer.runMonthlyInvoices()).toEqual([]);
    expect(store.rows("invoices")).toEqual([]);
  });

  it("dates the line on a funded invoice with the last day of the stay in the month", async () => {
    const type = await writer.saveFundingType({
      name: "Example Funder",
      recipientName: "Example Branch",
      recipientAddress: "PO Box 1",
      details: [],
    });
    const full = await resident("Avery Sample", { monthlyRateCents: 300_000 });
    const left = await resident("Blake Sample", {
      monthlyRateCents: 300_000,
      admittedOn: "2026-01-01",
      dischargedOn: "2026-11-20",
    });
    const own = await resident("Casey Sample", { monthlyRateCents: 300_000 });
    for (const person of [full, left]) {
      await writer.addPatientFunding({
        patientId: person.id,
        fundingTypeId: type.id,
        detailValues: {},
        periodStart: null,
        periodEnd: null,
      });
    }
    await writer.runMonthlyInvoices();
    const dateOf = (patientId: string) =>
      store.all(
        `SELECT invoice_lines.service_date AS d FROM invoice_lines
         JOIN invoices ON invoices.id = invoice_lines.invoice_id WHERE invoices.patient_id = ?`,
        patientId,
      );
    expect(dateOf(full.id)).toEqual([{ d: "2026-11-30" }]);
    expect(dateOf(left.id)).toEqual([{ d: "2026-11-20" }]);
    expect(dateOf(own.id)).toEqual([{ d: null }]);
  });

  it("uses December's run to bill the previous year's month in January", async () => {
    await resident("Avery Sample", {
      monthlyRateCents: 310_000,
      monthlyRateLabel: "Room and board",
    });
    today = "2027-01-05";
    await writer.runMonthlyInvoices();
    expect(lines()[0]).toMatchObject({
      name: "Room and board – December 2026",
      unit_price_cents: 310_000,
    });
  });
});
