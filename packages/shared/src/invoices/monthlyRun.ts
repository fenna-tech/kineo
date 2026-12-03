import { addCents } from "../money";
import type { Invoice, InvoiceStatus, LineItem, Patient, Profile, Visit } from "../types/models";
import { resolvedBillTo } from "../funding/billTo";
import { daysInResidence, type BillingMonth } from "./monthly";
import { sendProblems, type SendProblem } from "./sendProblems";
import { invoiceTotals } from "./totals";

/** Who pays an invoice: the person themself, a family member (or POA), or a funder. */
export type MonthlyPayer = "patient" | "family" | "funder";

/** One invoice in the month's run. */
export interface MonthlyRunRow {
  invoiceId: string;
  patientId: string;
  personName: string;
  /** The person's room, or "" when none is kept. */
  room: string;
  billToName: string;
  payer: MonthlyPayer;
  /** Days of the month the person stayed. */
  days: number;
  /** The invoice total in cents. */
  amountCents: number;
  status: Extract<InvoiceStatus, "draft" | "sent" | "paid">;
  /** Why a draft can't be sent yet; empty when it can, and for sent and paid invoices. */
  problems: SendProblem[];
}

export interface MonthlyRunTotals {
  readyCount: number;
  readyCents: number;
  /** Drafts that can't be sent yet. */
  needsDetailCount: number;
  /** What the first of them needs, safe to show; null when none do. */
  firstProblem: string | null;
  totalCount: number;
  totalCents: number;
}

export interface MonthlyRun {
  rows: MonthlyRunRow[];
  totals: MonthlyRunTotals;
}

/** The `billingMonth` value a month's lines carry, e.g. "2026-11". */
const monthKey = (month: BillingMonth) => `${month.year}-${String(month.month).padStart(2, "0")}`;

/**
 * The rows for the Monthly invoices screen: one per invoice (not cancelled) that has a line
 * for the billing month, ordered by name, with the totals above them. Ready means a draft
 * with nothing in the way of sending it; sent and paid invoices count only in the total.
 */
export function monthlyRun(input: {
  month: BillingMonth;
  invoices: readonly Invoice[];
  lineItems: readonly LineItem[];
  patients: readonly Patient[];
  visits: readonly Visit[];
  profile: Profile;
  /** Invoices that haven't reached the server yet. */
  pending: ReadonlySet<string>;
}): MonthlyRun {
  const { month, lineItems, profile, pending } = input;
  const key = monthKey(month);
  const rows: MonthlyRunRow[] = [];
  for (const invoice of input.invoices) {
    if (invoice.status === "cancelled") continue;
    const lines = lineItems
      .filter((line) => line.invoiceId === invoice.id)
      .toSorted((a, b) => a.position - b.position);
    if (!lines.some((line) => line.billingMonth === key)) continue;
    const patient = input.patients.find((candidate) => candidate.id === invoice.patientId);
    const billTo = resolvedBillTo(invoice, patient ?? null);
    const visitDates = input.visits
      .filter((visit) => visit.invoiceId === invoice.id)
      .map((visit) => visit.visitDate)
      .toSorted();
    const personName = patient?.fullName ?? "Unknown patient";
    let payer: MonthlyPayer = "family";
    if (billTo.kind === "funding") payer = "funder";
    else if (billTo.name.trim().toLowerCase() === personName.trim().toLowerCase()) {
      payer = "patient";
    }
    rows.push({
      invoiceId: invoice.id,
      patientId: invoice.patientId,
      personName,
      room: patient?.profileDetails.room?.trim() ?? "",
      billToName: billTo.name,
      payer,
      days: patient
        ? daysInResidence(
            {
              admittedOn: patient.profileDetails.admittedOn,
              dischargedOn: patient.profileDetails.dischargedOn,
            },
            month,
          )
        : 0,
      amountCents: invoiceTotals(lines, invoice).totalCents,
      status: invoice.status,
      problems: sendProblems({
        invoice,
        lineCount: lines.length,
        profile,
        pending: pending.has(invoice.id),
        billing: { billTo, lines, visitDates },
      }),
    });
  }
  rows.sort(
    (a, b) =>
      a.personName.localeCompare(b.personName, "en-CA") || a.invoiceId.localeCompare(b.invoiceId),
  );
  const ready = rows.filter((row) => row.status === "draft" && row.problems.length === 0);
  const needs = rows.filter((row) => row.problems.length > 0);
  return {
    rows,
    totals: {
      readyCount: ready.length,
      readyCents: addCents(0, ...ready.map((row) => row.amountCents)),
      needsDetailCount: needs.length,
      firstProblem: needs[0]?.problems[0]?.message ?? null,
      totalCount: rows.length,
      totalCents: addCents(0, ...rows.map((row) => row.amountCents)),
    },
  };
}
