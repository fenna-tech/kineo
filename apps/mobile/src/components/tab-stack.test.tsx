import { describe, expect, it, jest } from "@jest/globals";
import { popToRootWhenTabLeft } from "./tab-stack";

function navigation({ tabFocused, canGoBack }: { tabFocused: boolean; canGoBack: boolean }) {
  return {
    getParent: () => ({ isFocused: () => tabFocused }),
    canGoBack: () => canGoBack,
    popToTop: jest.fn(),
  };
}

describe("popToRootWhenTabLeft", () => {
  it("goes back to the first screen when another tab was chosen", () => {
    const nav = navigation({ tabFocused: false, canGoBack: true });
    popToRootWhenTabLeft(nav);
    expect(nav.popToTop).toHaveBeenCalledTimes(1);
  });

  it("stays put when moving within the tab", () => {
    const nav = navigation({ tabFocused: true, canGoBack: true });
    popToRootWhenTabLeft(nav);
    expect(nav.popToTop).not.toHaveBeenCalled();
  });

  it("does nothing when already on the first screen", () => {
    const nav = navigation({ tabFocused: false, canGoBack: false });
    popToRootWhenTabLeft(nav);
    expect(nav.popToTop).not.toHaveBeenCalled();
  });
});
