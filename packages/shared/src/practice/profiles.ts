import { z } from "zod";
import { BUILT_IN_TEMPLATES, type BuiltInTemplate } from "./templates";

/**
 * Practice profiles: one place that says what each kind of practice calls the people
 * it sees, which patient field groups show, which note templates it starts with and
 * how it invoices. The values match the server's practice_settings defaults.
 */

export const practiceTypeSchema = z.enum(["physio", "care_home", "support_worker"]);
export const personTermSchema = z.enum(["patient", "resident", "client"]);
export const patientFieldGroupSchema = z.enum([
  "reason",
  "child_parents",
  "contact",
  "custom",
  "room",
  "stay_dates",
  "funding_source",
  "contacts",
]);
export const billingPayerSchema = z.enum(["patient", "family", "funder", "facility"]);
export const invoiceFrequencySchema = z.enum(["per_visit", "monthly", "fortnightly"]);

export type PracticeType = z.infer<typeof practiceTypeSchema>;
export type PersonTerm = z.infer<typeof personTermSchema>;
export type PatientFieldGroup = z.infer<typeof patientFieldGroupSchema>;
export type BillingPayer = z.infer<typeof billingPayerSchema>;
export type InvoiceFrequency = z.infer<typeof invoiceFrequencySchema>;

export const PRACTICE_TYPES = practiceTypeSchema.options;
export const DEFAULT_PRACTICE_TYPE: PracticeType = "physio";
export const MIN_DRAFT_DAY = 1;
export const MAX_DRAFT_DAY = 28;
export const DEFAULT_DRAFT_DAY = 1;

export interface PracticeProfile {
  readonly label: string;
  readonly description: string;
  readonly personTerm: PersonTerm;
  readonly fieldGroups: readonly PatientFieldGroup[];
  /** A short line about how notes are written. */
  readonly notes: string;
  readonly billingPayers: readonly BillingPayer[];
  readonly invoiceFrequency: InvoiceFrequency;
  readonly templates: readonly BuiltInTemplate[];
}

export const PRACTICE_PROFILES: Readonly<Record<PracticeType, PracticeProfile>> = {
  physio: {
    label: "Physio or rehab clinic",
    description: "Visit notes and an invoice for each visit.",
    personTerm: "patient",
    fieldGroups: ["reason", "child_parents", "contact", "custom"],
    notes: "SOAP and treatment notes",
    billingPayers: ["patient", "funder"],
    invoiceFrequency: "per_visit",
    templates: BUILT_IN_TEMPLATES.physio,
  },
  care_home: {
    label: "Care home",
    description: "Daily care notes and a monthly invoice for each resident.",
    personTerm: "resident",
    fieldGroups: ["room", "stay_dates", "funding_source", "contacts", "custom"],
    notes: "Daily care notes and incident reports",
    billingPayers: ["family", "funder", "facility"],
    invoiceFrequency: "monthly",
    templates: BUILT_IN_TEMPLATES.care_home,
  },
  support_worker: {
    label: "Support worker",
    description: "Shift notes and an invoice every two weeks.",
    personTerm: "client",
    fieldGroups: ["reason", "contact", "contacts", "custom"],
    notes: "Shift notes",
    billingPayers: ["patient", "family", "funder"],
    invoiceFrequency: "fortnightly",
    templates: BUILT_IN_TEMPLATES.support_worker,
  },
};

export interface ProfileSettingsInput {
  readonly practiceType: PracticeType;
  readonly personTerm?: PersonTerm | null;
  readonly patientFieldGroups?: readonly PatientFieldGroup[] | null;
}

/** The patient field groups to show: the practice's own choice, or the profile's. */
export function resolvedFieldGroups(settings: ProfileSettingsInput): readonly PatientFieldGroup[] {
  return settings.patientFieldGroups ?? PRACTICE_PROFILES[settings.practiceType].fieldGroups;
}

/** What the practice calls the people it sees: its own choice, or the profile's. */
export function resolvedPersonTerm(settings: ProfileSettingsInput): PersonTerm {
  return settings.personTerm ?? PRACTICE_PROFILES[settings.practiceType].personTerm;
}

/** True only for a new account: not yet onboarded and nobody added yet. */
export function needsOnboarding(input: {
  readonly onboardedAt: string | null;
  readonly patientCount: number;
}): boolean {
  return input.onboardedAt === null && input.patientCount === 0;
}
