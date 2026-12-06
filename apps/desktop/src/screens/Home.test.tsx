import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDemoPractice } from "@kineo/data/demo";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

// Made-up demo IDs.
const JORDAN = "5eed0000-0000-4000-8000-000000000203";
const RILEY = "5eed0000-0000-4000-8000-000000000204";

beforeEach(() => {
  // Only the date is faked, so typing and clicking carry on as normal.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 12, 9, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

function emptyStore(overrides: Partial<ReturnType<typeof createDemoPractice>> = {}) {
  return new TestStore({
    ...createDemoPractice(),
    patients: [],
    visits: [],
    invoices: [],
    lineItems: [],
    ...overrides,
  });
}

describe("Home", () => {
  it("greets by first name with today's date and a quiet New patient button", () => {
    renderApp();
    const name = createDemoPractice().profile.fullName.value.split(" ")[0];
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(`Good morning, ${name}`);
    expect(screen.getByText("Thursday, November 12")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New patient" })).toBeTruthy();
    expect(
      screen.getByRole("searchbox", { name: "Search patients" }).getAttribute("placeholder"),
    ).toBe("Who are you seeing today? Search patients");
  });

  it("greets by the hour", () => {
    vi.setSystemTime(new Date(2026, 10, 12, 14, 0));
    const first = renderApp();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Good afternoon/);
    first.unmount();
    vi.setSystemTime(new Date(2026, 10, 12, 20, 0));
    renderApp();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Good evening/);
  });

  it("lists recent patients in a table, most recently seen first", () => {
    renderApp();
    const table = screen.getByRole("table");
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Recent", "Last visit", "Reason for visit", "Today's note"]);
    const rows = within(table).getAllByRole("row").slice(1);
    const cellText = (row: HTMLElement, index: number) =>
      within(row).getAllByRole("cell")[index]?.textContent;
    expect(rows.map((row) => cellText(row, 0))).toEqual([
      "RPRiley Placeholder",
      "JSJordan Sample",
      "CFCasey Fictional",
      "MTMorgan Testcase",
    ]);
    expect(rows.map((row) => cellText(row, 1))).toEqual(["6 Nov", "4 Nov", "3 Nov", "22 Oct"]);
    expect(rows.map((row) => cellText(row, 3))).toEqual(["—", "—", "—", "—"]);
  });

  it("shows when a visit was saved today", () => {
    const state = createDemoPractice();
    const visit = state.visits.find((v) => v.patientId === JORDAN);
    if (!visit) throw new Error("Demo data has no visit for Jordan.");
    const visits = state.visits.map((v) =>
      v.id === visit.id
        ? {
            ...v,
            visitDate: "2026-11-12",
            noteEditedAt: new Date(2026, 10, 12, 9, 5).toISOString(),
          }
        : v,
    );
    renderApp("/", new TestStore({ ...state, visits }));
    const cells = within(screen.getByRole("row", { name: /Jordan Sample/ })).getAllByRole("cell");
    expect(cells[1]?.textContent).toBe("Today");
    expect(cells[3]?.textContent).toBe("Saved 9:05");
  });

  it("shows the to-do cards: ready to invoice, waiting on payment and drafts", () => {
    renderApp();
    expect(screen.getByRole("heading", { level: 2, name: "To do" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ready to invoice" }).getAttribute("href")).toBe(
      "/ready-to-invoice",
    );
    expect(screen.getByText("3 visits")).toBeTruthy();
    expect(screen.getByText(/^\d+ patients? · oldest \d+ \w+$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Review visits" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Waiting on payment" }).getAttribute("href")).toBe(
      "/invoices",
    );
    expect(screen.getByText(/^\$[\d,]+\.\d{2}$/)).toBeTruthy();
    expect(screen.getByText(/^1 invoice · \d+ over 30 days$/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Drafts" }).getAttribute("href")).toBe("/invoices");
    expect(screen.getByText("Not sent yet")).toBeTruthy();
  });

  it("is all caught up when there's nothing to do", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      visits: [],
      invoices: [],
      lineItems: [],
    });
    renderApp("/", store);
    expect(screen.getByText("You're all caught up")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Drafts" })).toBeNull();
  });

  it("finds patients as you type and replaces the recent table", async () => {
    const { user } = renderApp();
    await user.type(screen.getByRole("searchbox", { name: "Search patients" }), "jor");
    const results = within(screen.getByRole("list", { name: "Matching patients" }));
    expect(results.getAllByRole("listitem")).toHaveLength(1);
    expect(results.getByText("Jordan Sample")).toBeTruthy();
    expect(results.getByText("Shoulder rehab")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says when no patient matches", async () => {
    const { user } = renderApp();
    await user.type(screen.getByRole("searchbox", { name: "Search patients" }), "  zed ");
    expect(screen.getByText("No patients match “zed”.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Show all patients" }));
    expect(screen.queryByText("No patients match “zed”.")).toBeNull();
  });

  it("brings the recent table back when the search is cleared", async () => {
    const { user } = renderApp();
    const search = screen.getByRole("searchbox", { name: "Search patients" });
    await user.type(search, "jor");
    await user.clear(search);
    expect(screen.getByRole("table")).toBeTruthy();
  });

  describe("opening things", () => {
    it("opens a patient from the search results", async () => {
      const { user, router } = renderApp();
      await user.type(screen.getByRole("searchbox", { name: "Search patients" }), "jor");
      const results = within(screen.getByRole("list", { name: "Matching patients" }));
      await user.click(results.getByRole("button", { name: /^Jordan Sample/ }));
      expect(router.state.location.pathname).toBe(`/patients/${JORDAN}`);
      expect(screen.getByRole("heading", { level: 1, name: "Jordan Sample" })).toBeTruthy();
    });

    it("opens a patient from a recent row", async () => {
      const { user, router } = renderApp();
      await user.click(within(screen.getByRole("table")).getByRole("link", { name: /Riley/ }));
      expect(router.state.location.pathname).toBe(`/patients/${RILEY}`);
    });

    it("opens a patient from anywhere on their row", async () => {
      const { user, router } = renderApp();
      const row = screen.getByRole("row", { name: /Riley Placeholder/ });
      await user.click(within(row).getByText("6 Nov"));
      expect(router.state.location.pathname).toBe(`/patients/${RILEY}`);
    });
  });

  it("opens the Ready to invoice list from its card and its Review visits button", async () => {
    const first = renderApp();
    await first.user.click(screen.getByRole("link", { name: "Ready to invoice" }));
    expect(first.router.state.location.pathname).toBe("/ready-to-invoice");
    first.unmount();
    const second = renderApp();
    await second.user.click(screen.getByRole("button", { name: "Review visits" }));
    expect(second.router.state.location.pathname).toBe("/ready-to-invoice");
    expect(screen.getByRole("heading", { level: 1, name: "Ready to invoice" })).toBeTruthy();
  });

  it("says there's nothing to invoice, with no Review visits button, when nothing is ready", () => {
    const state = createDemoPractice();
    const visits = state.visits.filter((visit) => visit.invoiceId !== null);
    renderApp("/", new TestStore({ ...state, visits }));
    expect(screen.getByText("0 visits")).toBeTruthy();
    expect(screen.getByText("Nothing to invoice")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review visits" })).toBeNull();
  });

  it("opens Invoices from the Waiting on payment and Drafts cards", async () => {
    const first = renderApp();
    await first.user.click(screen.getByRole("link", { name: "Waiting on payment" }));
    expect(first.router.state.location.pathname).toBe("/invoices");
    first.unmount();
    const second = renderApp();
    await second.user.click(screen.getByRole("link", { name: "Drafts" }));
    expect(second.router.state.location.pathname).toBe("/invoices");
  });

  it("counts a sent invoice over 30 days", () => {
    const state = createDemoPractice();
    const invoices = state.invoices.map((invoice) =>
      invoice.status === "sent"
        ? { ...invoice, sentAt: new Date(2026, 9, 1, 9, 0).toISOString() }
        : invoice,
    );
    renderApp("/", new TestStore({ ...state, invoices }));
    expect(screen.getByText("1 invoice · 1 over 30 days")).toBeTruthy();
  });

  it("no longer has See all invoices; the tab bar leads to Invoices", () => {
    renderApp();
    expect(screen.queryByRole("button", { name: "See all invoices" })).toBeNull();
    expect(
      within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", {
        name: "Invoices",
      }),
    ).toBeTruthy();
  });

  describe("adding patients", () => {
    it("offers a quiet New patient button once there are patients", async () => {
      const { user, router } = renderApp();
      await user.click(screen.getByRole("button", { name: "New patient" }));
      expect(router.state.location.pathname).toBe("/patients/new");
    });

    it("shows an empty state with one primary Add patient button when there are no patients", async () => {
      const { user, router } = renderApp("/", emptyStore());
      expect(screen.getByRole("heading", { level: 2, name: "No patients yet" })).toBeTruthy();
      expect(screen.getByText("Add your first patient to start a note.")).toBeTruthy();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.queryByRole("heading", { name: "To do" })).toBeNull();
      expect(screen.queryByText("You're all caught up")).toBeNull();
      expect(screen.getAllByRole("button", { name: "Add patient" })).toHaveLength(1);
      await user.click(screen.getByRole("button", { name: "Add patient" }));
      expect(router.state.location.pathname).toBe("/patients/new");
    });

    it("lists only what is missing before sending an invoice", async () => {
      const demo = createDemoPractice();
      const emptyProfile = {
        ...demo.profile,
        fullName: { ...demo.profile.fullName, value: "", showOnInvoice: true },
      };
      const { user, router } = renderApp(
        "/",
        emptyStore({ profile: emptyProfile, priceItems: [] }),
      );
      expect(screen.getByText(/Before you send an invoice:/).textContent).toBe(
        "Before you send an invoice: Fill in your profile · Add a price list item",
      );
      await user.click(screen.getByRole("button", { name: "Add a price list item" }));
      expect(router.state.location.pathname).toBe("/settings/price-list");
    });

    it("links to the profile when only that is missing, and shows nothing when all is set", async () => {
      const demo = createDemoPractice();
      const emptyProfile = {
        ...demo.profile,
        fullName: { ...demo.profile.fullName, value: "", showOnInvoice: true },
      };
      const first = renderApp("/", emptyStore({ profile: emptyProfile }));
      expect(screen.queryByRole("button", { name: "Add a price list item" })).toBeNull();
      await first.user.click(screen.getByRole("button", { name: "Fill in your profile" }));
      expect(first.router.state.location.pathname).toBe("/settings/profile");
    });

    it("hides the missing-items line when the profile and price list are done", () => {
      renderApp("/", emptyStore());
      expect(screen.queryByText(/Before you send an invoice:/)).toBeNull();
    });

    it("still offers to add a searched name as a new patient", async () => {
      const { user, router } = renderApp();
      await user.type(screen.getByRole("searchbox", { name: "Search patients" }), "zed");
      await user.click(screen.getByRole("button", { name: "Add “zed” as a new patient" }));
      expect(router.state.location.pathname).toBe("/patients/new");
    });
  });

  it("shows $0.00 when nothing is waiting on payment", () => {
    const state = createDemoPractice();
    const invoices = state.invoices.filter((invoice) => invoice.status !== "sent");
    renderApp("/", new TestStore({ ...state, invoices }));
    expect(screen.getByText("$0.00")).toBeTruthy();
    expect(screen.getByText("0 invoices · 0 over 30 days")).toBeTruthy();
  });

  it("shows No visits yet for a patient who hasn't been seen", () => {
    const state = createDemoPractice();
    const visits = state.visits.filter((visit) => visit.patientId !== JORDAN);
    renderApp("/", new TestStore({ ...state, visits }));
    const cells = within(screen.getByRole("row", { name: /Jordan Sample/ })).getAllByRole("cell");
    expect(cells[1]?.textContent).toBe("No visits yet");
  });
});
