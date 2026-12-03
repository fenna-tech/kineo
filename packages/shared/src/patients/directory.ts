import type { Patient } from "../types/models";
import type { ProfileContact } from "../practice/details";
import type { PatientFieldGroup } from "../practice/profiles";

/**
 * The patients list (desktop): which columns a practice sees, and the small rules its
 * cells and filters use. Columns follow the practice's field groups, not its type.
 */

export type PatientColumn =
  | "name"
  | "lastVisit"
  | "reason"
  | "contact"
  | "funding"
  | "room"
  | "wing"
  | "admitted"
  | "fundingSource"
  | "family"
  | "nextInvoice";

/**
 * The columns for a practice. Name is always first. A "room" group swaps Last visit,
 * Reason and Contact for Room and Wing; funding shows as a source column when the
 * practice keeps a funding source, otherwise as a chip. Next invoice shows for monthly
 * invoicing.
 */
export function patientColumns(
  groups: readonly PatientFieldGroup[],
  invoiceFrequency: "per_visit" | "monthly" | "fortnightly",
): PatientColumn[] {
  const has = (group: PatientFieldGroup) => groups.includes(group);
  const columns: PatientColumn[] = ["name"];
  if (has("room")) columns.push("room", "wing");
  else columns.push("lastVisit");
  if (has("reason")) columns.push("reason");
  if (has("contact")) columns.push("contact");
  if (has("stay_dates")) columns.push("admitted");
  columns.push(has("funding_source") ? "fundingSource" : "funding");
  if (has("contacts")) columns.push("family");
  if (invoiceFrequency === "monthly") columns.push("nextInvoice");
  return columns;
}

/** True when the discharge date is before `today` (both YYYY-MM-DD). */
export function isDischarged(patient: Pick<Patient, "profileDetails">, today: string): boolean {
  const dischargedOn = patient.profileDetails.dischargedOn;
  return dischargedOn !== undefined && dischargedOn < today;
}

/** The contact to show for family or POA: the first marked POA, else the first billed, else the first. */
export function familyContact(patient: Pick<Patient, "profileDetails">): ProfileContact | null {
  const contacts = patient.profileDetails.contacts ?? [];
  return (
    contacts.find((contact) => contact.poa === true) ??
    contacts.find((contact) => contact.billTo === true) ??
    contacts[0] ??
    null
  );
}

/** Up to two capital letters from a name: "Maya Okafor" is "MO". */
export function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (first === undefined) return "";
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return (
    (Array.from(first)[0] ?? "").toUpperCase() +
    (last ? (Array.from(last)[0] ?? "").toUpperCase() : "")
  );
}

/**
 * The next day a monthly invoice draft starts: this month's draft day if today hasn't
 * reached it, otherwise next month's (`today` is YYYY-MM-DD, `draftDay` 1 to 28).
 */
export function nextDraftDate(today: string, draftDay: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) throw new RangeError("Date must be YYYY-MM-DD.");
  if (!Number.isInteger(draftDay) || draftDay < 1 || draftDay > 28) {
    throw new RangeError("Draft day must be a whole number from 1 to 28.");
  }
  let year = Number(match[1]);
  let month = Number(match[2]);
  if (Number(match[3]) >= draftDay) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(draftDay).padStart(2, "0")}`;
}
