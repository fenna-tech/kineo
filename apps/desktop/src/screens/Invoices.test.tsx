import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

const tab = (name: RegExp) => screen.getByRole("button", { name });
const rowLabels = (group: string) =>
  within(screen.getByRole("table", { name: `Invoices: ${group}` }))
    .getAllByRole("button")
    .map((row) => row.getAttribute("aria-label"));

describe("Invoices list", () => {
  it("opens from Invoices in the tab bar", async () => {
    const { user, router } = renderApp();
    await user.click(screen.getByRole("link", { name: "Invoices" }));
    expect(router.state.location.pathname).toBe("/invoices");
    expect(screen.getByRole("heading", { level: 1, name: "Invoices" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Invoices" }).getAttribute("aria-current")).toBe(
      "page",
    );
  });

  it("shows the four groups as pills with counts, opening on the first with invoices", () => {
    renderApp("/invoices");
    const pills = within(screen.getByRole("group", { name: "Show invoices" })).getAllByRole(
      "button",
    );
    expect(pills.map((pill) => [pill.textContent, pill.getAttribute("aria-label")])).toEqual([
      ["Not sent yet · 1", "Not sent yet, 1 invoice"],
      ["Waiting · 1", "Waiting on payment, 1 invoice"],
      ["Paid · 1", "Paid, 1 invoice"],
      ["Cancelled · 0", "Cancelled, 0 invoices"],
    ]);
    expect(tab(/^Not sent yet/).getAttribute("aria-pressed")).toBe("true");
    expect(rowLabels("Not sent yet")).toEqual(["INV-0003, Casey Fictional, $120.00, Draft"]);
  });

  it("switches group from its pill, keeping it in the address", async () => {
    const { user, router } = renderApp("/invoices");
    await user.click(tab(/^Paid/));
    expect(router.state.location.search).toBe("?group=paid");
    expect(rowLabels("Paid")).toEqual(["INV-0001, Morgan Testcase, $120.00, Paid"]);
    await user.click(tab(/^Waiting on payment/));
    expect(rowLabels("Waiting on payment")).toEqual([
      "INV-0002, Morgan Testcase, $215.25, Waiting on payment",
    ]);
  });

  it("keeps a cancelled invoice in its own Cancelled group, with its number", async () => {
    const store = new TestStore();
    await store.cancelInvoice("5eed0000-0000-4000-8000-000000000302");
    renderApp("/invoices?group=cancelled", store);
    expect(tab(/^Cancelled/).textContent).toBe("Cancelled · 1");
    expect(tab(/^Waiting on payment/).textContent).toBe("Waiting · 0");
    expect(rowLabels("Cancelled")).toEqual(["INV-0002, Morgan Testcase, $215.25, Cancelled"]);
  });

  it("filters the shown group by number or name, and the footer follows", async () => {
    const { user } = renderApp("/invoices?group=paid");
    expect(screen.getByText("1 invoice · $120.00")).toBeTruthy();
    const search = screen.getByRole("searchbox", { name: "Search by number or patient" });
    await user.type(search, "zzz");
    expect(screen.getByText("No invoices match “zzz”")).toBeTruthy();
    expect(screen.queryByText(/^\d+ invoices? · /)).toBeNull();
    await user.clear(search);
    await user.type(search, "morgan");
    expect(rowLabels("Paid")).toEqual(["INV-0001, Morgan Testcase, $120.00, Paid"]);
    await user.clear(search);
    await user.type(search, "inv-0001");
    expect(rowLabels("Paid")).toEqual(["INV-0001, Morgan Testcase, $120.00, Paid"]);
  });

  it("totals the shown rows in the footer and the summary line", () => {
    renderApp("/invoices?group=waiting");
    expect(screen.getByText("1 invoice · $215.25")).toBeTruthy();
    expect(screen.getByText("Newest first")).toBeTruthy();
    expect(screen.getByText(/^\$215\.25 waiting on payment · \$/)).toBeTruthy();
  });

  it("shows Monthly invoices only for monthly invoicing, and opens it", async () => {
    renderApp("/invoices");
    expect(screen.queryByRole("button", { name: "Monthly invoices" })).toBeNull();
    const state = createDemoPractice();
    const { user, router } = renderApp(
      "/invoices",
      new TestStore({ ...state, settings: { ...state.settings, invoiceFrequency: "monthly" } }),
    );
    await user.click(screen.getByRole("button", { name: "Monthly invoices" }));
    expect(router.state.location.pathname).toBe("/invoices/monthly");
  });

  it("starts an invoice from Create invoice", async () => {
    const { user, router } = renderApp("/invoices");
    await user.click(screen.getByRole("button", { name: "Create invoice" }));
    expect(router.state.location.pathname).toBe("/ready-to-invoice");
  });

  it("says so when no invoice is cancelled", () => {
    renderApp("/invoices?group=cancelled");
    expect(screen.getByText("No cancelled invoices")).toBeTruthy();
    expect(screen.getByText("Invoices you cancel stay here as a record.")).toBeTruthy();
  });

  it("opens a sent invoice's detail", async () => {
    const { user, router } = renderApp("/invoices?group=waiting");
    await user.click(screen.getByRole("button", { name: /^INV-0002/ }));
    expect(router.state.location.pathname).toBe("/invoices/5eed0000-0000-4000-8000-000000000302");
    expect(screen.getByRole("heading", { level: 1, name: "INV-0002" })).toBeTruthy();
  });

  it("shows a newly created invoice first in Not sent yet", async () => {
    const store = new TestStore();
    await store.createInvoice("5eed0000-0000-4000-8000-000000000203", [
      "5eed0000-0000-4000-8000-000000000405",
    ]);
    renderApp("/invoices", store);
    expect(rowLabels("Not sent yet")[0]).toBe("INV-0004, Jordan Sample, $310.00, Draft");
  });

  it("says so when a group is empty", () => {
    const state = createDemoPractice();
    renderApp(
      "/invoices?group=waiting",
      new TestStore({
        ...state,
        invoices: state.invoices.filter((invoice) => invoice.status !== "sent"),
      }),
    );
    expect(tab(/^Waiting on payment/).textContent).toBe("Waiting · 0");
    expect(screen.getByText("You're all caught up")).toBeTruthy();
    expect(screen.getByText("Sent invoices waiting on payment show up here.")).toBeTruthy();
  });

  it("says when there are no invoices yet, without pills", () => {
    const state = createDemoPractice();
    renderApp("/invoices", new TestStore({ ...state, invoices: [], lineItems: [] }));
    expect(screen.getByText("No invoices yet")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Show invoices" })).toBeNull();
  });

  it("offers Open Ready to invoice when visits are ready and there are no invoices", async () => {
    const state = createDemoPractice();
    const { user, router } = renderApp(
      "/invoices",
      new TestStore({ ...state, invoices: [], lineItems: [] }),
    );
    await user.click(screen.getByRole("button", { name: "Open Ready to invoice" }));
    expect(router.state.location.pathname).toBe("/ready-to-invoice");
  });

  it("leaves out that button when no visits are ready", () => {
    const state = createDemoPractice();
    renderApp("/invoices", new TestStore({ ...state, invoices: [], lineItems: [], visits: [] }));
    expect(screen.getByText("No invoices yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Ready to invoice" })).toBeNull();
  });
});
