import { InvoiceRuleError } from "@kineo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoPracticeStore } from "../data/demoPracticeStore";
import { createDemoState, DemoStore, type DemoState } from "../data/store";
import { renderApp } from "../test/render";

const morgan = "5eed0000-0000-4000-8000-000000000201";
const casey = "5eed0000-0000-4000-8000-000000000202";
const jordan = "5eed0000-0000-4000-8000-000000000203";

/** Pretends one invoice hasn't reached the server, so it can't be sent yet. */
class PendingPracticeStore extends DemoPracticeStore {
  constructor(
    demo: DemoStore,
    private readonly pendingFor: (invoiceId: string) => boolean,
  ) {
    super(demo);
  }
  override isInvoicePending = (invoiceId: string) => this.pendingFor(invoiceId);
}

function careHome(frequency: "monthly" | "per_visit" = "monthly"): DemoState {
  const state = createDemoState();
  return {
    ...state,
    settings: { ...state.settings, invoiceFrequency: frequency, draftDay: 1 },
    patients: state.patients.map((patient) => {
      if (patient.id === morgan) {
        return { ...patient, profileDetails: { room: "12", monthlyRateCents: 310_000 } };
      }
      if (patient.id === jordan) {
        return { ...patient, profileDetails: { room: "7", monthlyRateCents: 200_000 } };
      }
      if (patient.id === casey) {
        return {
          ...patient,
          profileDetails: { admittedOn: "2026-11-16", monthlyRateCents: 300_000 },
        };
      }
      return patient;
    }),
  };
}

function open(state = careHome(), blocked?: (store: DemoStore) => (id: string) => boolean) {
  const demo = new DemoStore(state);
  const practice = blocked
    ? new PendingPracticeStore(demo, blocked(demo))
    : new DemoPracticeStore(demo);
  const run = vi.spyOn(practice, "runMonthlyInvoices");
  return { ...renderApp("/invoices/monthly", demo, null, practice), run, demo };
}

function box(name: string): HTMLInputElement {
  const input = screen.getByRole("checkbox", { name });
  if (!(input instanceof HTMLInputElement)) throw new Error("expected a checkbox input");
  return input;
}

const card = (name: string) => within(screen.getByRole("region", { name }));

const table = () => screen.findByRole("table", { name: "November invoices" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 3, 9, 0, 0) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Monthly invoices", () => {
  it("makes the month's drafts once on open and lists them", async () => {
    const { run } = open();
    const rows = within(await table())
      .getAllByRole("row")
      .slice(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: "November invoices" })).toBeTruthy();
    expect(screen.getByText("Recurring")).toBeTruthy();
    expect(
      screen.getByText("3 drafts · 1–30 Nov 2026 · nothing is sent until you send it"),
    ).toBeTruthy();
    expect(rows.map((row) => within(row).getAllByRole("cell")[1]?.textContent)).toEqual([
      "Casey Fictional",
      "Jordan Sample",
      "Morgan Testcase",
    ]);
    const jordanRow = rows[1];
    if (!jordanRow) throw new Error("expected a row");
    const cells = within(jordanRow).getAllByRole("cell");
    expect(cells.map((cell) => cell.textContent)).toEqual([
      "Send Jordan Sample",
      "Jordan Sample",
      "7",
      "Jordan Sample",
      "Patient",
      "30",
      "$2,000.00",
      "Draft",
    ]);
    expect(screen.getByText("Days are counted from admission and discharge dates.")).toBeTruthy();
  });

  it("shows ready, needs a detail and total cards", async () => {
    open(careHome(), (demo) => {
      let blockedId = "";
      return (id) => {
        blockedId ||=
          demo.getState().invoices.find((invoice) => invoice.patientId === jordan)?.id ?? "";
        return id === blockedId;
      };
    });
    await table();
    expect(card("Ready to send").getByText("2")).toBeTruthy();
    expect(card("Ready to send").getByText("$4,720.00")).toBeTruthy();
    expect(card("Needs a detail").getByText("1")).toBeTruthy();
    expect(card("Total this month").getByText("3")).toBeTruthy();
    expect(card("Total this month").getByText("$6,720.00")).toBeTruthy();
  });

  it("unticks and disables a row with a problem and opens its invoice to fix it", async () => {
    const { user, router } = open(
      careHome(),
      (demo) => (id) =>
        demo.getState().invoices.find((invoice) => invoice.id === id)?.patientId === jordan,
    );
    await table();
    expect(box("Send Jordan Sample").disabled).toBe(true);
    expect(box("Send Morgan Testcase").checked).toBe(true);
    expect(screen.getByRole("button", { name: "Send 2 ready" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Fix details for Jordan Sample" }));
    expect(router.state.location.pathname).toMatch(/^\/invoices\/(?!monthly)/);
  });

  it("sends the ticked drafts and says how many", async () => {
    const { user, demo } = open();
    await table();
    await user.click(screen.getByRole("checkbox", { name: "Send Casey Fictional" }));
    await user.click(screen.getByRole("button", { name: "Send 2 ready" }));
    expect(await screen.findByText("2 invoices sent")).toBeTruthy();
    const sent = demo.getState().invoices.filter((invoice) => invoice.status === "sent");
    expect(sent.map((invoice) => invoice.patientId)).toEqual(
      expect.arrayContaining([morgan, jordan]),
    );
    expect(demo.getState().invoices.find((invoice) => invoice.patientId === casey)?.status).toBe(
      "draft",
    );
  });

  it("stops at a failure and says which invoice and what to do", async () => {
    const { user, demo } = open();
    await table();
    vi.spyOn(demo, "sendInvoice").mockImplementation(() => {
      throw new InvoiceRuleError("Add at least one line item before sending.");
    });
    await user.click(screen.getByRole("button", { name: "Send 3 ready" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("wasn't sent. Add at least one line item before sending.");
    expect(alert.textContent).toContain("Open it to fix this");
    await waitFor(() => expect(screen.getByRole("button", { name: "Send 3 ready" })).toBeTruthy());
  });

  it("says when the next drafts will be made when invoices aren't monthly", async () => {
    const { run } = open(careHome("per_visit"));
    expect(await screen.findByText("No monthly drafts yet")).toBeTruthy();
    expect(
      screen.getByText(/Monthly drafts are made when invoices are set to monthly/),
    ).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Go to invoices" })).toBeTruthy();
  });

  it("says when the next drafts will be made before the draft day", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const state = careHome();
    open({ ...state, settings: { ...state.settings, draftDay: 5 } });
    expect(await screen.findByText("The next drafts are made on 5 Dec.")).toBeTruthy();
  });

  it("says so when nobody has a monthly rate", async () => {
    const state = careHome();
    open({ ...state, patients: state.patients.map((p) => ({ ...p, profileDetails: {} })) });
    expect(await screen.findByText("Nothing to bill for November")).toBeTruthy();
  });
});
