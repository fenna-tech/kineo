import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { HeroUINativeProvider } from "heroui-native";
import { useEffect, useRef } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { useToast, type AppToastConfig } from "./toast";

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
});
