import {
  billingPayerSchema,
  invoiceFrequencySchema,
  type BillingPayer,
  type InvoiceFrequency,
} from "./profiles";
import { personWords, type PersonNaming } from "./terms";

export const FREQUENCY_LABELS: Record<InvoiceFrequency, string> = {
  per_visit: "Per visit",
  monthly: "Monthly",
  fortnightly: "Fortnightly",
};

export const FREQUENCIES: readonly InvoiceFrequency[] = invoiceFrequencySchema.options;
export const PAYERS: readonly BillingPayer[] = billingPayerSchema.options;

/** The payer's checkbox label; "patient" reads as the practice's own word for the person. */
export function payerLabel(payer: BillingPayer, term: PersonNaming): string {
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
