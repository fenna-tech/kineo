import type { PracticeData } from "@kineo/data";
import {
  formatCad,
  invoiceNumberLabel,
  invoiceTotals,
  notYetOnServerCopy,
  type InvoiceStatus,
} from "@kineo/shared";

/** One invoice in the Invoices list, worded for display. */
export interface InvoiceRow {
  id: string;
  /** The invoice number, or "Given when you're online" until it reaches the server. */
  number: string;
  patientName: string;
  total: string;
  /** The total in cents, for adding up a group. */
  totalCents: number;
  status: InvoiceStatus;
}

/**
 * Every invoice for the Invoices tab, newest first (by when it was created, then
 * by number). Totals come from @kineo/shared; this only words them. An invoice in
 * `pending` hasn't reached the server yet, which may still give it a different
 * number, so its row says so instead of showing the proposed one.
 */
export function invoiceRows(
  practice: Pick<PracticeData, "invoices" | "patients" | "lineItems" | "settings">,
  pending: ReadonlySet<string> = new Set(),
): InvoiceRow[] {
  const { invoices, patients, lineItems, settings } = practice;
  const names = new Map(patients.map((patient) => [patient.id, patient.fullName]));
  return invoices
    .toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.number - a.number)
    .map((invoice) => {
      const totalCents = invoiceTotals(
        lineItems.filter((line) => line.invoiceId === invoice.id),
        invoice,
      ).totalCents;
      return {
        id: invoice.id,
        number: invoiceNumberText(invoice, settings, pending),
        patientName: names.get(invoice.patientId) ?? "Unknown patient",
        total: formatCad(totalCents),
        totalCents,
        status: invoice.status,
      };
    });
}

/**
 * The number to show for an invoice in a list: its number once it's on the server,
 * otherwise the same "Given when you're online" as the invoice screen.
 */
export function invoiceNumberText(
  invoice: PracticeData["invoices"][number],
  settings: PracticeData["settings"],
  pending: ReadonlySet<string>,
): string {
  return pending.has(invoice.id)
    ? notYetOnServerCopy("phone").numberValue
    : invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
}
