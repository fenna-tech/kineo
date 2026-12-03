import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, within } from "@testing-library/react-native";
import { patientRow, renderScreen, TEST_NOW, TEST_OWNER, visitRow } from "@/test/render-screen";
import { ReadyToInvoice } from "./index";

const mockRouter = {
  canGoBack: jest.fn<() => boolean>(),
  back: jest.fn<() => void>(),
  navigate: jest.fn<(href: unknown) => void>(),
  replace: jest.fn<(href: unknown) => void>(),
};
// jest.mock is hoisted above mockRouter, so look it up when the screen uses it.
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useIsFocused: () => true,
}));

beforeEach(() => {
  jest.clearAllMocks();
});

// Made-up test data only.
const RILEY = "11111111-1111-4111-8111-111111111111";
const ALEX = "22222222-2222-4222-8222-222222222222";
const SAM = "33333333-3333-4333-8333-333333333333";
const INVOICE = "bbbbbbbb-0000-4000-8000-000000000001";
const TODAY = new Date(2026, 10, 12, 12);
const TYPE = "eeeeeeee-0000-4000-8000-000000000001";

/** A made-up $120 item on a visit. */
function itemRow(id: string, visitId: string) {
  return {
    id,
    owner_id: TEST_OWNER,
    visit_id: visitId,
    price_item_id: null,
    name: "Physio session 60 min",
    unit_price_cents: 12000,
    quantity: 1,
    position: 0,
    created_at: TEST_NOW,
  };
}

const ROWS = {
  patients: [
    patientRow(RILEY, "Riley Example"),
    patientRow(ALEX, "Alex Sample"),
    patientRow(SAM, "Sam Madeup"),
  ],
  visits: [
    visitRow("aaaaaaaa-0000-4000-8000-000000000001", RILEY, "2026-11-10", "A note."),
    visitRow("aaaaaaaa-0000-4000-8000-000000000002", ALEX, "2026-11-02", "A note."),
    visitRow("aaaaaaaa-0000-4000-8000-000000000003", ALEX, "2026-11-09", "A note."),
    visitRow("aaaaaaaa-0000-4000-8000-000000000004", SAM, "2026-10-30", "A note.", INVOICE),
  ],
  visit_items: [
    itemRow("cccccccc-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"),
    itemRow("cccccccc-0000-4000-8000-000000000002", "aaaaaaaa-0000-4000-8000-000000000003"),
    // On an invoice already: not counted.
    itemRow("cccccccc-0000-4000-8000-000000000003", "aaaaaaaa-0000-4000-8000-000000000004"),
  ],
  funding_types: [
    {
      id: TYPE,
      owner_id: TEST_OWNER,
      name: "Autism Funding",
      recipient_name: "Example Branch",
      recipient_address: null,
      details: JSON.stringify([]),
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    },
  ],
  patient_fundings: [
    {
      id: "dddddddd-0000-4000-8000-000000000001",
      owner_id: TEST_OWNER,
      patient_id: ALEX,
      funding_type_id: TYPE,
      detail_values: JSON.stringify({}),
      period_start: null,
      period_end: null,
      ended_on: null,
      created_at: TEST_NOW,
      updated_at: TEST_NOW,
    },
  ],
};

describe("Ready to invoice", () => {
  it("lists patients with visits waiting, the one waiting longest first, with dates, bill to and amount", async () => {
    await renderScreen(<ReadyToInvoice today={TODAY} />, ROWS);
    expect(screen.getByRole("header", { name: "Ready to invoice" })).toBeTruthy();
    expect(screen.getByText("3 visits from 2 patients")).toBeTruthy();
    const rows = within(screen.getByLabelText("Patients ready to invoice")).getAllByRole("button");
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
      "Alex Sample, 2 visits, 2 Nov – 9 Nov, Autism Funding, $240.00",
      "Riley Example, 1 visit, 10 Nov, Self-pay",
    ]);
    expect(screen.getByText("2 visits · 2 Nov – 9 Nov")).toBeTruthy();
    expect(screen.getByText("$240.00")).toBeTruthy();
  });

  it("opens a patient's New invoice", async () => {
    await renderScreen(<ReadyToInvoice today={TODAY} />, ROWS);
    await fireEvent.press(screen.getByRole("button", { name: /^Riley Example, 1 visit/ }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/new-invoice/[patientId]",
      params: { patientId: RILEY },
    });
  });

  it("is all caught up when every visit is invoiced", async () => {
    await renderScreen(<ReadyToInvoice />, { ...ROWS, visits: ROWS.visits.slice(3) });
    expect(screen.getByText("You're all caught up")).toBeTruthy();
  });
});
