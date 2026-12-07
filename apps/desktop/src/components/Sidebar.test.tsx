import { render, screen, within } from "@testing-library/react";
import { todoCounts } from "@kineo/shared";
import type { SyncStatusSummary } from "@kineo/shared";
import { describe, expect, it } from "vitest";
import { RouterProvider } from "react-router";
import { createDemoPractice } from "@kineo/data/demo";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { createAppRouter } from "../router";
import { PendingChangesProvider, SyncStatusProvider } from "../data/syncStatus";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

function mainNav() {
  return within(screen.getByRole("navigation", { name: "Main" }));
}

describe("sidebar", () => {
  it("lists Home, Patients, Invoices, Ready to invoice and Funding, then Settings", () => {
    renderApp();
    expect(
      mainNav()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Home",
      "Patients",
      expect.stringMatching(/^Invoices$/),
      expect.stringMatching(/^Ready to invoice/),
      "Funding",
    ]);
    const sidebar = within(screen.getByRole("complementary", { name: "Sidebar" }));
    expect(sidebar.getByRole("link", { name: "Settings" })).toBeTruthy();
  });

  it("shows the practice name and its initial, with no practice type under it", () => {
    renderApp();
    const sidebar = within(screen.getByRole("complementary", { name: "Sidebar" }));
    const state = createDemoPractice();
    const name = state.profile.clinicName.value || state.profile.fullName.value;
    expect(sidebar.getByText(name)).toBeTruthy();
    expect(sidebar.queryByText("Physio or rehab clinic")).toBeNull();
  });

  it.each([
    ["/", "Home"],
    ["/patients", "Patients"],
    ["/patients/new", "Patients"],
    ["/invoices", "Invoices"],
    ["/ready-to-invoice", /^Ready to invoice/],
    ["/settings/funding-types", "Funding"],
  ] as const)("marks the current place on %s", (path, name) => {
    renderApp(path);
    const current = mainNav()
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toBe(mainNav().getByRole("link", { name }));
  });

  it("marks Settings, and not Funding, on a settings screen", () => {
    renderApp("/settings/profile");
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(
      mainNav().getByRole("link", { name: "Funding" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it("calls the people residents when the practice chose that word", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      settings: { ...state.settings, personTerm: "resident" },
    });
    renderApp("/", store);
    expect(mainNav().getByRole("link", { name: "Residents" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Search residents/ })).toBeTruthy();
  });

  it("counts the visits ready to invoice, as Home's To do card does", () => {
    const state = createDemoPractice();
    const { readyVisits } = todoCounts(state.visits, state.invoices);
    expect(readyVisits).toBeGreaterThan(0);
    renderApp();
    expect(mainNav().getByRole("link", { name: /^Ready to invoice/ }).textContent).toBe(
      `Ready to invoice${readyVisits}`,
    );
  });

  it("goes to each place from its link", async () => {
    const { user, router } = renderApp();
    await user.click(mainNav().getByRole("link", { name: "Invoices" }));
    expect(router.state.location.pathname).toBe("/invoices");
    await user.click(mainNav().getByRole("link", { name: /^Ready to invoice/ }));
    expect(router.state.location.pathname).toBe("/ready-to-invoice");
    await user.click(mainNav().getByRole("link", { name: "Funding" }));
    expect(router.state.location.pathname).toBe("/settings/funding-types");
    await user.click(mainNav().getByRole("link", { name: "Patients" }));
    expect(router.state.location.pathname).toBe("/patients");
  });

  it("opens Settings on its first page, with no back link", async () => {
    const { user, router } = renderApp("/settings/funding-types");
    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(router.state.location.pathname).toBe("/settings/practice");
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
  });

  it("opens Home and focuses the patient search from the search field", async () => {
    const { user, router } = renderApp("/invoices");
    await user.click(screen.getByRole("button", { name: /^Search patients/ }));
    expect(router.state.location.pathname).toBe("/");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search patients" }));
  });

  it("focuses the patient search on Cmd+K or Ctrl+K from any screen", async () => {
    const { user, router } = renderApp("/settings");
    await user.keyboard("{Meta>}k{/Meta}");
    expect(router.state.location.pathname).toBe("/");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search patients" }));

    await user.click(screen.getByRole("heading", { level: 1 }));
    expect(document.activeElement).not.toBe(
      screen.getByRole("searchbox", { name: "Search patients" }),
    );
    await user.keyboard("{Control>}k{/Control}");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search patients" }));
  });

  it("leaves Cmd+K alone while someone is typing, so unsaved text stays", async () => {
    const { user, router } = renderApp("/patients/new");
    await user.click(screen.getAllByRole("textbox")[0]!);
    await user.keyboard("{Meta>}k{/Meta}");
    expect(router.state.location.pathname).toBe("/patients/new");
  });

  function renderWithSync(status: SyncStatusSummary | null, pending: boolean) {
    render(
      <SyncStatusProvider value={status}>
        <PendingChangesProvider value={pending}>
          <PracticeStoreProvider store={new TestStore()}>
            <RouterProvider router={createAppRouter(["/"])} />
          </PracticeStoreProvider>
        </PendingChangesProvider>
      </SyncStatusProvider>,
    );
  }

  function syncDotElement() {
    return screen.getByRole("complementary", { name: "Sidebar" }).querySelector("[data-sync-dot]");
  }

  it.each([
    [{ hasSynced: true, connected: true }, false],
    [null, true],
  ] as const)("shows no sync dot for %j with pending changes %j", (status, pending) => {
    renderWithSync(status, pending);
    expect(syncDotElement()).toBeNull();
    expect(screen.queryByText("Synced")).toBeNull();
  });

  it.each([
    [{ hasSynced: true, connected: true }, true, "pending", "Syncing changes"],
    [{ hasSynced: false, connected: true }, false, "pending", "Syncing changes"],
    [
      { hasSynced: true, connected: false },
      false,
      "offline",
      "Offline. Changes are saved on this computer.",
    ],
    [
      { hasSynced: true, connected: true, uploadRefused: true },
      false,
      "refused",
      "Changes not saved. Kineō will keep trying.",
    ],
  ] as const)(
    "shows a quiet dot by the practice name for %j with pending changes %j",
    (status, pending, dot, label) => {
      renderWithSync(status, pending);
      const sidebar = within(screen.getByRole("complementary", { name: "Sidebar" }));
      const element = sidebar.getByRole("img", { name: label });
      expect(element.getAttribute("data-sync-dot")).toBe(dot);
      expect(element.getAttribute("title")).toBe(label);
    },
  );
});
