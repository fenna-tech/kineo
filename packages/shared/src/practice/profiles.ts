import { z } from "zod";
import {
  MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH,
  MAX_PATIENT_CUSTOM_DETAILS,
  type PatientCustomDetailInput,
} from "../patients/details";

/**
 * How a practice works: what it calls the people it sees, which patient fields show,
 * its own extra fields, who it bills and how often. The practice picks each freely.
 */

export const personTermSchema = z.enum(["patient", "resident", "client"]);
/** "custom" is kept for older app versions; one-off details now always show. */
export const patientFieldGroupSchema = z.enum([
  "reason",
  "child_parents",
  "contact",
  "date_of_birth",
  "room",
  "stay_dates",
  "care_level",
  "funding_source",
  "contacts",
  "custom",
]);
export const billingPayerSchema = z.enum(["patient", "family", "funder", "facility"]);
export const invoiceFrequencySchema = z.enum(["per_visit", "monthly", "fortnightly"]);

export type PersonTerm = z.infer<typeof personTermSchema>;

export const MAX_CUSTOM_PERSON_WORD_LENGTH = 30;

/** Letters (any language), then letters, spaces, hyphens, apostrophes or full stops. */
const CUSTOM_PERSON_WORD = /^\p{L}[\p{L}\p{M} '’.-]*$/u;

/** Trims and closes up runs of spaces, as the word is saved. */
export function tidyPersonWord(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

const customPersonWordSchema = z
  .string()
  .transform(tidyPersonWord)
  .pipe(z.string().min(1).max(MAX_CUSTOM_PERSON_WORD_LENGTH).regex(CUSTOM_PERSON_WORD));

/**
 * The practice's own word for the people it sees, for one and for several
 * ("member", "members"). When set it replaces the chosen personTerm.
 */
export const customPersonTermSchema = z.object({
  singular: customPersonWordSchema,
  plural: customPersonWordSchema,
});
export type CustomPersonTerm = z.infer<typeof customPersonTermSchema>;
export type PatientFieldGroup = z.infer<typeof patientFieldGroupSchema>;
export type BillingPayer = z.infer<typeof billingPayerSchema>;
export type InvoiceFrequency = z.infer<typeof invoiceFrequencySchema>;

export const MIN_DRAFT_DAY = 1;
export const MAX_DRAFT_DAY = 28;
export const DEFAULT_DRAFT_DAY = 1;

/** The fields a new practice starts with (and what a null choice means, as on the server). */
export const DEFAULT_FIELD_GROUPS: readonly PatientFieldGroup[] = [
  "reason",
  "child_parents",
  "contact",
];

/** The fields a practice can tick in Settings and onboarding, in order. */
export const PATIENT_FIELD_CHOICES: readonly { group: PatientFieldGroup; label: string }[] = [
  { group: "reason", label: "Reason for visit" },
  { group: "child_parents", label: "Child and parent names" },
  { group: "contact", label: "Email and phone" },
  { group: "date_of_birth", label: "Date of birth" },
  { group: "room", label: "Room and wing" },
  { group: "stay_dates", label: "Admission and discharge dates" },
  { group: "care_level", label: "Care level" },
  { group: "funding_source", label: "Funding source" },
  { group: "contacts", label: "Family or POA contacts" },
];
export const DEFAULT_PERSON_TERM: PersonTerm = "patient";

const labelKey = (label: string) => label.trim().toLowerCase();

/** A field the practice added itself; it shows as a detail on every patient. */
export const practiceCustomFieldSchema = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1).max(MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH),
  /** Whether a new value starts out shown on invoices. */
  showOnInvoice: z.boolean(),
});
export type PracticeCustomField = z.infer<typeof practiceCustomFieldSchema>;

export const practiceCustomFieldsSchema = z
  .array(practiceCustomFieldSchema)
  .max(MAX_PATIENT_CUSTOM_DETAILS)
  .refine((fields) => new Set(fields.map((f) => labelKey(f.label))).size === fields.length, {
    message: "Each field name can only be used once.",
  });

export interface ProfileSettingsInput {
  readonly personTerm?: PersonTerm | null;
  readonly customPersonTerm?: CustomPersonTerm | null;
  readonly patientFieldGroups?: readonly PatientFieldGroup[] | null;
  readonly customFields?: readonly PracticeCustomField[];
}

/** The patient field groups to show, always with "custom": one-off details are always allowed. */
export function resolvedFieldGroups(settings: ProfileSettingsInput): readonly PatientFieldGroup[] {
  const groups = settings.patientFieldGroups ?? DEFAULT_FIELD_GROUPS;
  return groups.includes("custom") ? groups : [...groups, "custom"];
}

/** What the practice calls the people it sees. */
export function resolvedPersonTerm(settings: ProfileSettingsInput): PersonTerm {
  return settings.personTerm ?? DEFAULT_PERSON_TERM;
}

/** A detail belongs to a practice field when it has the field's id or name. */
function isFieldDetail(detail: PatientCustomDetailInput, field: PracticeCustomField): boolean {
  return detail.id === field.id || labelKey(detail.label) === labelKey(field.label);
}

/** A patient's details plus an empty one for each practice field they don't have yet. */
export function withPracticeFields(
  details: readonly PatientCustomDetailInput[],
  fields: readonly PracticeCustomField[],
): PatientCustomDetailInput[] {
  return [
    ...details.map((detail) => ({ ...detail })),
    ...fields
      .filter((field) => !details.some((detail) => isFieldDetail(detail, field)))
      .map((field) => ({
        id: field.id,
        label: field.label,
        value: "",
        showOnInvoice: field.showOnInvoice,
      })),
  ];
}

/** The details to save: practice fields left empty are dropped, not errors. */
export function withoutEmptyPracticeFields(
  details: readonly PatientCustomDetailInput[],
  fields: readonly PracticeCustomField[],
): PatientCustomDetailInput[] {
  return details.filter(
    (detail) => detail.value.trim() !== "" || !fields.some((field) => isFieldDetail(detail, field)),
  );
}

/**
 * A patient's details after the practice renamed a field or flipped its invoice switch:
 * values filled in for that field (same id) take the field's name and switch.
 */
export function followPracticeFields<T extends PatientCustomDetailInput>(
  details: readonly T[],
  fields: readonly PracticeCustomField[],
): T[] {
  return details.map((detail) => {
    const field = fields.find((candidate) => candidate.id === detail.id);
    if (!field) return detail;
    // A patient's labels must differ, so a name another of their details has isn't taken.
    const clash = details.some(
      (other) => other !== detail && labelKey(other.label) === labelKey(field.label),
    );
    return {
      ...detail,
      label: clash ? detail.label : field.label,
      showOnInvoice: field.showOnInvoice,
    };
  });
}

/** True only for a new account: not yet onboarded and nobody added yet. */
export function needsOnboarding(input: {
  readonly onboardedAt: string | null;
  readonly patientCount: number;
}): boolean {
  return input.onboardedAt === null && input.patientCount === 0;
}

/** What the Practice profile settings page edits. Words and fields are always shown as chosen, never as "default". */
export interface PracticeProfileDraft {
  personTerm: PersonTerm;
  /** The practice's own word, when it picked Other; it wins over personTerm. */
  customPersonTerm: CustomPersonTerm | null;
  fieldGroups: readonly PatientFieldGroup[];
  customFields: readonly PracticeCustomField[];
  billingPayers: readonly BillingPayer[];
  invoiceFrequency: InvoiceFrequency;
}

/** The page's starting values from the saved settings. */
export function practiceProfileDraftOf(
  settings: ProfileSettingsInput & {
    readonly customFields: readonly PracticeCustomField[];
    readonly billingPayers: readonly BillingPayer[];
    readonly invoiceFrequency: InvoiceFrequency;
  },
): PracticeProfileDraft {
  return {
    personTerm: resolvedPersonTerm(settings),
    customPersonTerm: settings.customPersonTerm ?? null,
    // One-off details always show, so "custom" isn't a choice here.
    fieldGroups: resolvedFieldGroups(settings).filter((group) => group !== "custom"),
    customFields: settings.customFields,
    billingPayers: settings.billingPayers,
    invoiceFrequency: settings.invoiceFrequency,
  };
}

function sameItems(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

/** Whether two drafts would save the same settings (order of groups and payers aside). */
export function samePracticeProfileDraft(
  a: PracticeProfileDraft,
  b: PracticeProfileDraft,
): boolean {
  return (
    a.personTerm === b.personTerm &&
    a.customPersonTerm?.singular === b.customPersonTerm?.singular &&
    a.customPersonTerm?.plural === b.customPersonTerm?.plural &&
    sameItems(a.fieldGroups, b.fieldGroups) &&
    JSON.stringify(a.customFields) === JSON.stringify(b.customFields) &&
    sameItems(a.billingPayers, b.billingPayers) &&
    a.invoiceFrequency === b.invoiceFrequency
  );
}
