import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../test/render";
import { Wordmark } from "./Wordmark";

const invoke = vi.hoisted(() =>
  vi.fn<(command: string, args?: unknown) => Promise<unknown>>(async () => null),
);
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(null);
});

const SETTINGS_SCREENS = [
  "/settings/account",
  "/settings/practice",
  "/settings/profile",
  "/settings/price-list",
  "/settings/invoice-numbers",
  "/settings/invoice-style",
  "/settings/note-templates",
];

describe("Wordmark and legal links", () => {
  it.each(["/", "/patients/new", "/invoices", ...SETTINGS_SCREENS.slice(1)])(
    "shows no legal links on %s",
    (path) => {
      renderApp(path);
      expect(screen.queryByRole("navigation", { name: "Legal" })).toBeNull();
    },
  );

  it("shows Terms and Privacy at the bottom of Appearance and account", () => {
    renderApp("/settings/account");
    const footer = screen.getByRole("contentinfo");
    const legal = within(footer).getByRole("navigation", { name: "Legal" });
    expect(within(legal).getByRole("link", { name: "Terms" }).getAttribute("href")).toBe(
      "https://getkineo.work/terms/",
    );
    expect(within(legal).getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe(
      "https://getkineo.work/privacy/",
    );
  });

  it("opens the legal pages in the default browser, not inside the app", async () => {
    const { user, router } = renderApp("/settings/account");
    await user.click(screen.getByRole("link", { name: "Privacy" }));
    expect(invoke).toHaveBeenCalledWith("open_in_browser", {
      url: "https://getkineo.work/privacy/",
    });
    expect(router.state.location.pathname).toBe("/settings/account");
  });

  it("says what to do if the page can't be opened", async () => {
    invoke.mockRejectedValueOnce("Couldn't open the page.");
    const { user } = renderApp("/settings/account");
    await user.click(screen.getByRole("link", { name: "Terms" }));
    expect(
      await screen.findByText(
        "Couldn't open the page. Visit https://getkineo.work/terms/ in your browser.",
      ),
    ).toBeTruthy();
  });

  it("draws the macron as a separate bar over a plain o", () => {
    render(<Wordmark />);
    const wordmark = screen.getByRole("img", { name: "Kineō" });
    expect(wordmark.textContent).toBe("kineo");
    expect(wordmark.textContent).not.toContain("ō");
  });
});
