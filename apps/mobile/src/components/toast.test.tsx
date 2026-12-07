import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useRef } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { toastScreenChanged, useToast, type AppToastConfig, type AppToastManager } from "./toast";

const METRICS = initialWindowMetrics ?? {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

function Shows({ config }: { config: string | AppToastConfig }) {
  const { toast } = useToast();
  const shown = useRef(false);
  useEffect(() => {
    // Once, even if the effect runs twice (as in development).
    if (shown.current) return;
    shown.current = true;
    toast.show(config);
  }, [toast, config]);
  return null;
}

/** Hands the test the toast manager, to show several toasts in turn. */
async function renderManager(): Promise<AppToastManager> {
  let manager: AppToastManager | undefined;
  function Grab() {
    manager = useToast().toast;
    return null;
  }
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
          <Grab />
        </HeroUINativeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
  if (!manager) throw new Error("No toast manager");
  return manager;
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
  });
}

function undoToast(label: string, onActionPress = jest.fn()): AppToastConfig {
  return { label, actionLabel: "Undo", duration: "persistent", onActionPress };
}

async function show(config: string | AppToastConfig) {
  await render(
    <GestureHandlerRootView>
      <SafeAreaProvider initialMetrics={METRICS}>
        <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
          <Shows config={config} />
        </HeroUINativeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>,
  );
}

describe("useToast", () => {
  it("shows a confirmation from its label alone, with a way to dismiss it", async () => {
    await show("Note saved");
    // HeroUI Native draws each toast twice in tests, so look for at least one.
    expect((await screen.findAllByText("Note saved")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Dismiss" }).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("alert")).toEqual([]);
  });

  it("announces a problem", async () => {
    await show({ variant: "danger", label: "Couldn't save. Try again." });
    const alerts = await screen.findAllByRole("alert");
    expect(alerts[0]?.props.children).toBe("Couldn't save. Try again.");
  });

  it("runs its action, which can hide the toast", async () => {
    const onActionPress = jest.fn(({ hide }: { hide: () => void }) => hide());
    await show({
      label: "Visit deleted",
      actionLabel: "Undo",
      onActionPress,
      duration: "persistent",
    });
    const [undo] = await screen.findAllByRole("button", { name: "Undo" });
    if (!undo) throw new Error("No Undo button");
    await fireEvent.press(undo);
    expect(onActionPress).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect(screen.queryAllByText("Visit deleted")).toEqual([]);
  });

  it("shows one toast at a time: a new one replaces the one showing", async () => {
    const toast = await renderManager();
    await act(() => void toast.show(undoToast("Visit deleted")));
    await act(() => void toast.show(undoToast("Item removed")));
    await act(() => void toast.show("Note saved"));
    await settle();
    expect(screen.queryAllByText("Visit deleted")).toEqual([]);
    expect(screen.queryAllByText("Item removed")).toEqual([]);
    expect(screen.getAllByText("Note saved").length).toBeGreaterThan(0);
  });

  it("drops an Undo toast once its screen is left", async () => {
    toastScreenChanged("/invoice/1");
    const toast = await renderManager();
    await act(() => void toast.show(undoToast("Marked paid")));
    await act(() => toastScreenChanged("/invoice/1"));
    await settle();
    expect(screen.getAllByText("Marked paid").length).toBeGreaterThan(0);
    await act(() => toastScreenChanged("/patients"));
    await settle();
    expect(screen.queryAllByText("Marked paid")).toEqual([]);
  });

  it("keeps a toast shown while leaving on the screen it lands on, until that's left", async () => {
    toastScreenChanged("/patient/1/funding/2");
    const toast = await renderManager();
    await act(() => void toast.show({ ...undoToast("Funding ended"), shownWhileLeaving: true }));
    await act(() => toastScreenChanged("/patient/1"));
    await settle();
    expect(screen.getAllByText("Funding ended").length).toBeGreaterThan(0);
    await act(() => toastScreenChanged("/"));
    await settle();
    expect(screen.queryAllByText("Funding ended")).toEqual([]);
  });

  it("only closes the toast when its Undo no longer applies", async () => {
    const onActionPress = jest.fn();
    await show({ ...undoToast("Marked unpaid", onActionPress), isStale: () => true });
    const [button] = await screen.findAllByRole("button", { name: "Undo" });
    if (!button) throw new Error("No Undo button");
    await fireEvent.press(button);
    expect(onActionPress).not.toHaveBeenCalled();
    await settle();
    expect(screen.queryAllByText("Marked unpaid")).toEqual([]);
  });
});
