import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/render";

describe("navigation", () => {
  it("opens Settings from the sidebar and comes back with the back link", async () => {
    const { user } = renderApp();
    expect(
      screen.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();

    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe(
      "page",
    );

    await user.click(screen.getByRole("button", { name: "Back to Home" }));
    expect(
      screen.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ }),
    ).toBeTruthy();
  });

  it("goes Home from the back link when there's no screen to go back to", async () => {
    const { user, router } = renderApp("/settings/profile");
    await user.click(screen.getByRole("button", { name: "Back to Settings" }));
    expect(router.state.location.pathname).toBe("/");
    expect(
      screen.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ }),
    ).toBeTruthy();
  });

  it("sends an unknown screen Home", () => {
    const { router } = renderApp("/nowhere");
    expect(router.state.location.pathname).toBe("/");
  });

  it("has a left sidebar on every screen and no top bar", () => {
    renderApp("/settings/profile");
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();
    expect(screen.queryByRole("banner")).toBeNull();
  });
});
