import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { accountRequestMailto } from "@kineo/shared";
import { createDemoPractice } from "@kineo/data/demo";
import { SETTINGS_SECTIONS } from "../components/SettingsScreen";
import { renderApp } from "../test/render";
import { APPEARANCE_STORAGE_KEY } from "../theme/appearance";
import { TestStore } from "../test/testStore";

const { openUrl } = vi.hoisted(() => ({ openUrl: vi.fn<(url: string) => Promise<void>>() }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: () => Promise.resolve("0.1.0") }));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl }));

describe("Settings footer", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "isTauri");
    openUrl.mockReset();
  });

  it("shows Terms, Privacy, Send feedback, Close account or get your data and the app version", async () => {
    renderApp("/settings/account");
    const legal = screen.getByRole("navigation", { name: "Legal" });
    expect(within(legal).getByRole("link", { name: "Terms" })).toBeTruthy();
    expect(within(legal).getByRole("link", { name: "Privacy" })).toBeTruthy();
    expect(within(legal).getByRole("link", { name: "Send feedback" })).toBeTruthy();
    expect(
      within(legal).getByRole("link", { name: "Close account or get your data" }),
    ).toBeTruthy();
    const links = within(legal).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Terms",
      "Privacy",
      "Send feedback",
      "Close account or get your data",
    ]);
    expect(await screen.findByText("Kineō 0.1.0")).toBeTruthy();
  });

  it("opens the feedback email with the version and nothing else", async () => {
    Object.assign(globalThis, { isTauri: true });
    openUrl.mockResolvedValue(undefined);
    const { user } = renderApp("/settings/account");
    await screen.findByText("Kineō 0.1.0");
    await user.click(screen.getByRole("link", { name: "Send feedback" }));
    expect(openUrl).toHaveBeenCalledTimes(1);
    const url = new URL(openUrl.mock.calls[0]?.[0] ?? "");
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe("support@fenna.tech");
    expect(url.searchParams.get("body")).toBe("\n\n\u2014\nKineō 0.1.0");
  });

  it("opens the account request email with the prompt, app name, and version", async () => {
    Object.assign(globalThis, { isTauri: true });
    openUrl.mockResolvedValue(undefined);
    const { user } = renderApp("/settings/account");
    await screen.findByText("Kineō 0.1.0");
    await user.click(screen.getByRole("link", { name: "Close account or get your data" }));
    expect(openUrl).toHaveBeenCalledTimes(1);
    expect(openUrl).toHaveBeenCalledWith(accountRequestMailto("Kineō", "0.1.0"));
    const rawUrl = openUrl.mock.calls[0]?.[0] ?? "";
    const url = new URL(rawUrl);
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe("support@fenna.tech");
    expect(url.searchParams.get("subject")).toBe("Kineō account request");
    expect(url.searchParams.get("body")).toBe(
      "\n\nTell us if you'd like to close your account or get a copy of your data.\n\n\u2014\nKineō 0.1.0",
    );
  });

  it("contains no patient PII or note text in the account request mailto call", async () => {
    Object.assign(globalThis, { isTauri: true });
    openUrl.mockResolvedValue(undefined);
    const { user } = renderApp("/settings/account");
    await screen.findByText("Kineō 0.1.0");
    await user.click(screen.getByRole("link", { name: "Close account or get your data" }));
    const calledUrl = openUrl.mock.calls[0]?.[0] ?? "";
    expect(calledUrl).not.toContain("Jordan Example");
    expect(calledUrl).not.toContain("Sample Clinic");
    expect(calledUrl).not.toContain("Harbour Physio");
  });
});

function settingsNav() {
  return within(screen.getByRole("navigation", { name: "Settings sections" }));
}

describe("Settings", () => {
  it("opens on Practice profile", () => {
    const { router } = renderApp("/settings");
    expect(router.state.location.pathname).toBe("/settings/practice");
    expect(screen.getByRole("heading", { level: 1, name: "Practice profile" })).toBeTruthy();
  });

  it("lists every settings page in order, with the current one marked", () => {
    renderApp("/settings/practice");
    const links = settingsNav().getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Practice profile",
      "Your profile",
      "Price list and tax",
      "Invoice numbers",
      "Invoice style",
      "Note templates",
      "Note suggestions",
      "Funding types",
      "Appearance and account",
    ]);
    expect(
      settingsNav().getByRole("link", { name: "Practice profile" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(
      settingsNav().getByRole("link", { name: "Your profile" }).getAttribute("aria-current"),
    ).toBeNull();
  });

  it.each(SETTINGS_SECTIONS.filter((section) => section.paths.length > 0))(
    "opens $label from the nav",
    async ({ label, to }) => {
      const { user, router } = renderApp(
        to === "/settings/practice" ? "/settings/account" : "/settings/practice",
      );
      await user.click(settingsNav().getByRole("link", { name: label }));
      expect(router.state.location.pathname).toBe(to);
      expect(settingsNav().getByRole("link", { name: label }).getAttribute("aria-current")).toBe(
        "page",
      );
    },
  );

  it("links to Funding types, which the sidebar marks as Funding", async () => {
    const { user, router } = renderApp("/settings/practice");
    await user.click(settingsNav().getByRole("link", { name: "Funding types" }));
    expect(router.state.location.pathname).toBe("/settings/funding-types");
  });

  it("opens Invoice numbers on the price list page", () => {
    renderApp("/settings/invoice-numbers");
    expect(screen.getByRole("heading", { level: 1, name: "Price list and tax" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Invoice numbers" })).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: 2, name: "Invoice numbers" }),
    );
  });

  it("flags Your profile when a field shown on invoices is empty", () => {
    const state = createDemoPractice();
    const store = new TestStore({
      ...state,
      profile: { ...state.profile, phone: { value: "", showOnInvoice: true } },
    });
    renderApp("/settings/practice", store);
    const link = settingsNav().getByRole("link", { name: /^Your profile/ });
    expect(within(link).getByRole("img", { name: "Needs attention" })).toBeTruthy();
  });

  it("doesn't flag Your profile when nothing is missing", () => {
    renderApp("/settings/practice");
    expect(settingsNav().queryByRole("img", { name: "Needs attention" })).toBeNull();
  });

  it("switches Appearance at once and remembers it on this computer", async () => {
    const { user } = renderApp("/settings/account");
    expect(screen.getByRole("heading", { level: 1, name: "Appearance and account" })).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Appearance" });
    expect(
      within(group).getByRole("radio", { name: "Match system" }).getAttribute("aria-checked"),
    ).toBe("true");
    await user.click(within(group).getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("dark");
    expect(within(group).getByRole("radio", { name: "Dark" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    await user.click(within(group).getByRole("radio", { name: "Match system" }));
    expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe("system");
  });
});
