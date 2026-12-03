import { patientRow, TEST_NOW, TEST_OWNER, visitRow } from "@/test/render-screen";

/*
 * Made-up rows for the patient and note editor screen tests, as the local
 * database stores them. Riley has four visits: two not invoiced, one on a sent
 * invoice and one on a paid invoice.
 */

export const RILEY = "11111111-1111-4111-8111-111111111111";
export const OTHER = "22222222-2222-4222-8222-222222222222";
export const V_OLD = "aaaaaaaa-0000-4000-8000-000000000001";
export const V_NEW = "aaaaaaaa-0000-4000-8000-000000000002";
export const V_PAID = "aaaaaaaa-0000-4000-8000-000000000003";
export const V_SENT = "aaaaaaaa-0000-4000-8000-000000000004";
export const V_TODAY = "aaaaaaaa-0000-4000-8000-000000000005";
export const TODAY = new Date(2026, 10, 12);
export const I_PAID = "bbbbbbbb-0000-4000-8000-000000000001";
export const I_SENT = "bbbbbbbb-0000-4000-8000-000000000002";

export function invoiceRow(id: string, number: number, status: "draft" | "sent" | "paid") {
  return {
    id,
    owner_id: TEST_OWNER,
    patient_id: RILEY,
    number,
    status,
    tax_enabled: 0,
    tax_rate_basis_points: 0,
    sent_at: status === "draft" ? null : TEST_NOW,
    paid_at: status === "paid" ? TEST_NOW : null,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
  };
}

export const PATIENTS = [
  patientRow(RILEY, "Riley Example", "Knee pain"),
  patientRow(OTHER, "Alex Sample"),
];
export const VISITS = [
  visitRow(V_OLD, RILEY, "2026-10-28", "Started exercises."),
  visitRow(V_NEW, RILEY, "2026-11-04", "Less swelling."),
  visitRow(V_PAID, RILEY, "2026-10-01", "First assessment.", I_PAID),
  visitRow(V_SENT, RILEY, "2026-10-14", "Taped the knee.", I_SENT),
  visitRow("aaaaaaaa-0000-4000-8000-000000000009", OTHER, "2026-11-10", "Someone else's note."),
];
export const TODAYS_VISIT = visitRow(V_TODAY, RILEY, "2026-11-12", "Morning session.");
export const ROWS = {
  patients: PATIENTS,
  visits: VISITS,
  invoices: [invoiceRow(I_PAID, 1, "paid"), invoiceRow(I_SENT, 2, "sent")],
};

/** What a note write reads first: the patient, or the visit with its invoice's status. */
export function lookup(sql: string, parameters: unknown[]): unknown {
  if (sql.includes("FROM visit_items")) {
    return VISIT_ITEMS.filter((row) => row.visit_id === parameters[0]).toSorted(
      (a, b) => a.position - b.position,
    );
  }
  if (sql.includes("FROM patients")) return parameters[0] === RILEY ? PATIENTS[0] : null;
  if (sql.includes("FROM note_templates")) {
    return [SOAP, CHECK].find((row) => row.id === parameters[0]) ?? null;
  }
  const visit = [...VISITS, TODAYS_VISIT].find((row) => row.id === parameters[0]);
  if (!visit) return null;
  const invoice = ROWS.invoices.find((row) => row.id === visit.invoice_id);
  return { ...visit, invoice_status: invoice?.status ?? null };
}

export const P_ASSESS = "dddddddd-0000-4000-8000-000000000001";
export const P_TAPE = "dddddddd-0000-4000-8000-000000000002";
export const PRICES = [
  priceRow(P_ASSESS, "Initial assessment", 12000),
  priceRow(P_TAPE, "Taping", 1999),
];

export function priceRow(id: string, name: string, cents: number) {
  return {
    id,
    owner_id: TEST_OWNER,
    name,
    unit_price_cents: cents,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
  };
}

export function itemRow(
  id: string,
  visitId: string,
  priceId: string,
  name: string,
  quantity: number,
  position: number,
) {
  return {
    id,
    owner_id: TEST_OWNER,
    visit_id: visitId,
    price_item_id: priceId,
    name,
    unit_price_cents: priceId === P_ASSESS ? 12000 : 1999,
    quantity,
    position,
    created_at: TEST_NOW,
  };
}

export const VISIT_ITEMS = [
  itemRow("eeeeeeee-0000-4000-8000-000000000002", V_NEW, P_TAPE, "Taping", 2, 1),
  itemRow("eeeeeeee-0000-4000-8000-000000000001", V_NEW, P_ASSESS, "Initial assessment", 1, 0),
  itemRow("eeeeeeee-0000-4000-8000-000000000003", V_SENT, P_TAPE, "Taping", 1, 0),
];
/** Like `lookup`, but the visit is gone (as after Delete visit), so Undo puts it back. */
export const gone = (sql: string, parameters: unknown[]) =>
  sql.startsWith("SELECT id FROM visits") ? null : lookup(sql, parameters);
export const WITH_PRICES = { ...ROWS, price_items: PRICES, visit_items: VISIT_ITEMS };

export const TYPE_ID = "cccccccc-0000-4000-8000-000000000001";
export const DETAIL_ID = "cccccccc-0000-4000-8000-000000000002";
export const FUNDING_ID = "cccccccc-0000-4000-8000-000000000003";
export const ENDED_ID = "cccccccc-0000-4000-8000-000000000004";

export const fundingTypeRow = {
  id: TYPE_ID,
  owner_id: TEST_OWNER,
  name: "Autism Funding",
  recipient_name: "Example Branch",
  recipient_address: "PO Box 1",
  details: JSON.stringify([
    { id: DETAIL_ID, label: "Billing number", kind: "text", show_on_invoice: true },
  ]),
  created_at: TEST_NOW,
  updated_at: TEST_NOW,
};

export function fundingRow(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    owner_id: TEST_OWNER,
    patient_id: RILEY,
    funding_type_id: TYPE_ID,
    detail_values: JSON.stringify({ [DETAIL_ID]: "4821" }),
    period_start: "2026-04-01",
    period_end: "2027-03-31",
    ended_on: null,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
    ...over,
  };
}

export const WITH_FUNDING = {
  ...ROWS,
  funding_types: [fundingTypeRow],
  patient_fundings: [fundingRow(FUNDING_ID)],
};

/** The rows with a visit already saved today. */
export const WITH_TODAY = { ...ROWS, visits: [...VISITS, TODAYS_VISIT] };
/** Every visit is on an invoice. */
export const ALL_INVOICED = { ...ROWS, visits: VISITS.filter((row) => row.invoice_id !== null) };

export const SOAP_ID = "ffffffff-0000-4000-8000-000000000001";
export const CHECK_ID = "ffffffff-0000-4000-8000-000000000002";

/** A note template as the local database stores it. */
export function templateRow(
  id: string,
  name: string,
  sections: unknown[],
  position: number,
  isDefault = false,
) {
  return {
    id,
    owner_id: TEST_OWNER,
    name,
    description: null,
    sections: JSON.stringify(sections),
    is_default: isDefault ? 1 : 0,
    position,
    archived_at: null,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
  };
}

export const SOAP = templateRow(
  SOAP_ID,
  "SOAP note",
  [
    { id: "subjective", label: "Subjective", hint: "What they tell you", kind: "text" },
    { id: "plan", label: "Plan", kind: "text" },
  ],
  0,
  true,
);
export const CHECK = templateRow(
  CHECK_ID,
  "Daily care",
  [
    { id: "mood", label: "Mood", kind: "choice", options: ["Settled", "Unsettled"] },
    { id: "meals", label: "Meals", kind: "multi", options: ["Breakfast", "Lunch", "Dinner"] },
  ],
  1,
);

/** A practice's settings as the local database stores them. */
export function settingsRow(over: Record<string, unknown> = {}) {
  return {
    id: "99999999-0000-4000-8000-000000000001",
    owner_id: TEST_OWNER,
    created_at: TEST_NOW,
    updated_at: TEST_NOW,
    ...over,
  };
}
