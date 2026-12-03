import { render, screen, within } from "@testing-library/react";
import { todoCounts } from "@kineo/shared";
import { describe, expect, it } from "vitest";
import { RouterProvider } from "react-router";
import { DemoPracticeStore } from "../data/demoPracticeStore";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { createDemoState, DemoStore } from "../data/store";
import { createAppRouter } from "../router";
import { SyncStatusProvider } from "../data/syncStatus";
import { renderApp } from "../test/render";
import { syncLabel, syncTone } from "./Sidebar";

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

  it("shows the practice name, its profile and its initial", () => {
    renderApp();
    const sidebar = within(screen.getByRole("complementary", { name: "Sidebar" }));
    const state = createDemoState();
    const name = state.profile.clinicName.value || state.profile.fullName.value;
    expect(sidebar.getByText(name)).toBeTruthy();
    expect(sidebar.getByText("Physio or rehab clinic")).toBeTruthy();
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

  it("calls the people residents in a care home", () => {
    const state = createDemoState();
    const store = new DemoStore({
      ...state,
      settings: { ...state.settings, practiceType: "care_home", personTerm: null },
    });
    renderApp("/", store);
    expect(mainNav().getByRole("link", { name: "Residents" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Search residents/ })).toBeTruthy();
    expect(screen.getByText("Care home")).toBeTruthy();
  });

  it("counts the visits ready to invoice, as Home's To do card does", () => {
    const state = createDemoState();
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

  it("says only what's true about syncing", () => {
    expect(syncLabel(null)).toBe("Stored on this device");
    expect(syncLabel({ hasSynced: true, connected: true })).toBe("Synced");
    expect(syncLabel({ hasSynced: true, connected: false })).toBe(
      "Offline · stored on this device",
    );
    expect(syncLabel({ hasSynced: false, connected: true })).toBe("Syncing…");
    expect(syncLabel({ hasSynced: true, connected: true, uploadRefused: true })).toBe(
      "Changes not saved",
    );
  });

  it("tones the sync line: quiet, amber offline, red when refused", () => {
    expect(syncTone(null)).toBe("quiet");
    expect(syncTone({ hasSynced: true, connected: true })).toBe("quiet");
    expect(syncTone({ hasSynced: false, connected: true })).toBe("quiet");
    expect(syncTone({ hasSynced: true, connected: false })).toBe("offline");
    expect(syncTone({ hasSynced: true, connected: true, uploadRefused: true })).toBe("refused");
  });

  it.each([
    [{ hasSynced: true, connected: false }, "Offline · stored on this device", "offline"],
    [{ hasSynced: false, connected: true }, "Syncing…", "quiet"],
    [{ hasSynced: true, connected: true, uploadRefused: true }, "Changes not saved", "refused"],
  ] as const)("shows %j on the sync line", (status, label, tone) => {
    render(
      <SyncStatusProvider value={status}>
        <PracticeStoreProvider store={new DemoPracticeStore(new DemoStore())}>
          <RouterProvider router={createAppRouter(["/"])} />
        </PracticeStoreProvider>
      </SyncStatusProvider>,
    );
    expect(screen.getByText(label).closest("p")?.getAttribute("data-sync-tone")).toBe(tone);
  });

  it("shows the sync status reported to the app", () => {
    render(
      <SyncStatusProvider value={{ hasSynced: true, connected: true }}>
        <PracticeStoreProvider store={new DemoPracticeStore(new DemoStore())}>
          <RouterProvider router={createAppRouter(["/"])} />
        </PracticeStoreProvider>
      </SyncStatusProvider>,
    );
    expect(screen.getByText("Synced")).toBeTruthy();
  });
});
