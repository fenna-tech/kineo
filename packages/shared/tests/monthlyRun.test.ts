import { describe, expect, it } from "vitest";
import { monthlyRun } from "../src";
import type { Invoice, LineItem, Patient, Profile } from "../src";

const owner = "user_test";
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const month = { year: 2026, month: 11, start: "2026-11-01", end: "2026-11-30" };

const profile: Profile = {
  ownerId: owner,
  fullName: { value: "Alex Example", showOnInvoice: true },
  title: { value: "Manager", showOnInvoice: false },
  clinicName: { value: "Example Care Home", showOnInvoice: true },
  address: { value: "1 Sample Street", showOnInvoice: true },
  phone: { value: "", showOnInvoice: false },
  updatedAt: "2026-10-01T16:00:00Z",
};

function patient(n: number, fullName: string, profileDetails: Patient["profileDetails"]): Patient {
  return {
    id: uuid(n),
    ownerId: owner,
    fullName,
    reasonForVisit: "",
    isChild: false,
    parentNames: [],
    parentNamesOnInvoice: false,
    email: "",
    emailOnInvoice: false,
    phone: "",
    phoneOnInvoice: false,
    customDetails: [],
    detailsRequired: false,
    profileDetails,
    createdAt: "2026-10-01T16:00:00Z",
    updatedAt: "2026-10-01T16:00:00Z",
  };
}

function invoice(n: number, patientId: string, overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: uuid(n),
    ownerId: owner,
    patientId,
    number: n,
    displayNumber: null,
    status: "draft",
    taxEnabled: false,
    taxRateBasisPoints: 0,
    sentAt: null,
    paidAt: null,
    cancelledAt: null,
    cancelledVisitDates: null,
    patientDetails: [],
    createdAt: "2026-12-01T16:00:00Z",
    updatedAt: "2026-12-01T16:00:00Z",
    ...overrides,
  };
}

function line(n: number, invoiceId: string, cents: number, billingMonth: string | null): LineItem {
  return {
    id: uuid(n),
    ownerId: owner,
    invoiceId,
    priceItemId: null,
    name: "Accommodation",
    unitPriceCents: cents,
    quantity: 1,
    position: 0,
    serviceDate: null,
    visitId: null,
    billingMonth,
  };
}

const ada = patient(1, "Ada Sample", { room: "12", admittedOn: "2026-11-16" });
const bo = patient(2, "Bo Example", { room: "7" });
const cy = patient(3, "Cy Testcase", {});

const base = {
  month,
  patients: [bo, ada, cy],
  visits: [],
  profile,
  pending: new Set<string>(),
};

describe("monthlyRun", () => {
  it("returns one row per invoice with a line for the month, by name", () => {
    const run = monthlyRun({
      ...base,
      invoices: [invoice(11, bo.id), invoice(12, ada.id), invoice(13, cy.id)],
      lineItems: [
        line(21, uuid(11), 310_000, "2026-11"),
        line(22, uuid(12), 155_000, "2026-11"),
        line(23, uuid(13), 99_900, "2026-10"),
      ],
    });
    expect(run.rows.map((row) => row.personName)).toEqual(["Ada Sample", "Bo Example"]);
    expect(run.rows[0]).toMatchObject({
      room: "12",
      days: 15,
      amountCents: 155_000,
      status: "draft",
      billToName: "Ada Sample",
      payer: "patient",
      problems: [],
    });
    expect(run.rows[1]).toMatchObject({ room: "7", days: 30, amountCents: 310_000 });
  });

  it("totals the ready drafts and the whole month", () => {
    const run = monthlyRun({
      ...base,
      invoices: [invoice(11, bo.id), invoice(12, ada.id, { status: "sent" })],
      lineItems: [line(21, uuid(11), 310_001, "2026-11"), line(22, uuid(12), 155_000, "2026-11")],
    });
    expect(run.totals).toEqual({
      readyCount: 1,
      readyCents: 310_001,
      needsDetailCount: 0,
      firstProblem: null,
      totalCount: 2,
      totalCents: 465_001,
    });
    expect(run.rows.map((row) => row.status)).toEqual(["sent", "draft"]);
  });

  it("leaves out cancelled invoices", () => {
    const run = monthlyRun({
      ...base,
      invoices: [invoice(11, bo.id, { status: "cancelled" })],
      lineItems: [line(21, uuid(11), 310_000, "2026-11")],
    });
    expect(run.rows).toEqual([]);
    expect(run.totals.totalCount).toBe(0);
    expect(run.totals.totalCents).toBe(0);
  });

  it("is empty when nothing was billed for the month", () => {
    const run = monthlyRun({ ...base, invoices: [], lineItems: [] });
    expect(run.rows).toEqual([]);
    expect(run.totals).toEqual({
      readyCount: 0,
      readyCents: 0,
      needsDetailCount: 0,
      firstProblem: null,
      totalCount: 0,
      totalCents: 0,
    });
  });

  it("counts a draft that can't be sent as needing a detail, with the first message", () => {
    const run = monthlyRun({
      ...base,
      profile: { ...profile, phone: { value: "", showOnInvoice: true } },
      invoices: [invoice(11, bo.id), invoice(12, ada.id)],
      lineItems: [line(21, uuid(11), 310_000, "2026-11"), line(22, uuid(12), 155_000, "2026-11")],
    });
    expect(run.totals.readyCount).toBe(0);
    expect(run.totals.needsDetailCount).toBe(2);
    expect(run.totals.firstProblem).toBe("Add your phone before sending. It's shown on invoices.");
    expect(run.rows.every((row) => row.problems.length === 1)).toBe(true);
  });

  it("flags an invoice that hasn't reached the server", () => {
    const run = monthlyRun({
      ...base,
      pending: new Set([uuid(11)]),
      invoices: [invoice(11, bo.id)],
      lineItems: [line(21, uuid(11), 310_000, "2026-11")],
    });
    expect(run.totals.readyCount).toBe(0);
    expect(run.totals.needsDetailCount).toBe(1);
  });

  it("names family and funders as payer, and falls back to the person's own bill to", () => {
    const run = monthlyRun({
      ...base,
      invoices: [
        invoice(11, bo.id, {
          billTo: { kind: "patient", name: "Dee Example (POA)", address: "2 Sample Road" },
        }),
        invoice(12, ada.id, {
          billTo: {
            kind: "funding",
            patientFundingId: null,
            fundingName: "Health authority",
            name: "Sample Health Authority",
            address: "3 Sample Avenue",
            details: [],
          },
        }),
      ],
      lineItems: [line(21, uuid(11), 100, "2026-11"), line(22, uuid(12), 200, "2026-11")],
    });
    const byName = Object.fromEntries(run.rows.map((row) => [row.personName, row]));
    expect(byName["Bo Example"]).toMatchObject({
      payer: "family",
      billToName: "Dee Example (POA)",
    });
    expect(byName["Ada Sample"]).toMatchObject({ payer: "funder" });
  });

  it("counts a stay that ended mid-month and gives 0 days for an unknown patient", () => {
    const left = patient(4, "Di Example", { dischargedOn: "2026-11-10" });
    const run = monthlyRun({
      ...base,
      patients: [left],
      invoices: [invoice(11, left.id), invoice(12, uuid(99))],
      lineItems: [line(21, uuid(11), 100, "2026-11"), line(22, uuid(12), 100, "2026-11")],
    });
    expect(run.rows.find((row) => row.personName === "Di Example")?.days).toBe(10);
    expect(run.rows.find((row) => row.personName === "Unknown patient")?.days).toBe(0);
  });

  it("adds tax into the amount", () => {
    const run = monthlyRun({
      ...base,
      invoices: [invoice(11, bo.id, { taxEnabled: true, taxRateBasisPoints: 500 })],
      lineItems: [line(21, uuid(11), 10_001, "2026-11")],
    });
    // 5% of $100.01 is $5.0005, rounded half up to $5.00.
    expect(run.rows[0]?.amountCents).toBe(10_501);
  });
});
