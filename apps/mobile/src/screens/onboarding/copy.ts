import {
  PRACTICE_PROFILES,
  personWords,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type PracticeType,
} from "@kineo/shared";

/** The lowercase words for each patient field group, as in the desktop onboarding. */
const FIELD_GROUP_TEXT: Record<PatientFieldGroup, string> = {
  reason: "reason for visit",
  child_parents: "parent details for children",
  contact: "contact details",
  custom: "your own fields",
  room: "room",
  stay_dates: "admission date",
  funding_source: "funding source",
  contacts: "family or POA contact",
};

const NOTES_SUMMARY: Record<PracticeType, string> = {
  physio: "visit notes",
  care_home: "daily care notes",
  support_worker: "shift notes",
};

const INVOICES_SUMMARY: Record<InvoiceFrequency, string> = {
  per_visit: "per-visit invoices",
  monthly: "monthly invoices",
  fortnightly: "fortnightly invoices",
};

export const FREQUENCY_LABELS: Record<InvoiceFrequency, string> = {
  per_visit: "Per visit",
  monthly: "Monthly",
  fortnightly: "Fortnightly",
};

export const FREQUENCIES: readonly InvoiceFrequency[] = ["per_visit", "monthly", "fortnightly"];
export const PAYERS: readonly BillingPayer[] = ["patient", "family", "funder", "facility"];

/** A short line under a practice type: "Residents · daily care notes · monthly invoices". */
export function typeSummary(type: PracticeType): string {
  const profile = PRACTICE_PROFILES[type];
  return [
    personWords(profile.personTerm).Plural,
    NOTES_SUMMARY[type],
    INVOICES_SUMMARY[profile.invoiceFrequency],
  ].join(" · ");
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1] ?? ""}`;
}

/** Lowercases a name's first letter for the middle of a sentence, but leaves "SOAP" alone. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

/** The panel under the practice types: what the chosen type changes. */
export function typeChanges(type: PracticeType): string {
  const profile = PRACTICE_PROFILES[type];
  const fields = joinList(profile.fieldGroups.map((group) => FIELD_GROUP_TEXT[group]));
  const template = (profile.templates.find((item) => item.isDefault) ?? profile.templates[0])?.name;
  const notes = template ? ` Notes start from the ${lowerFirst(template)} template.` : "";
  return `${personWords(profile.personTerm).Plural} get ${fields}.${notes}`;
}

/** The payer's checkbox label; "patient" reads as the practice's own word for the person. */
export function payerLabel(payer: BillingPayer, term: PersonTerm): string {
  if (payer === "patient") return personWords(term).Singular;
  if (payer === "family") return "Family or POA";
  if (payer === "funder") return "Agency or funder";
  return "Facility";
}

/** "1st", "2nd", "3rd", "11th"… for the draft day. */
export function ordinal(day: number): string {
  const last = day % 10;
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
  return `${day}${suffix}`;
}
