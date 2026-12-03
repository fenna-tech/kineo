import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { HeroUINativeProvider } from "heroui-native";
import type { ReactNode } from "react";
import { Text } from "react-native";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { EmptyState, Notice } from "./states";

const METRICS = initialWindowMetrics ?? {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

async function renderUi(ui: ReactNode) {
  await render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        {ui}
      </HeroUINativeProvider>
    </SafeAreaProvider>,
  );
}

describe("EmptyState", () => {
  it("says what's empty as a heading, the next step, and shows its actions", async () => {
    await renderUi(
      <EmptyState icon="search" title="No patients match “Mya”" body="Check the spelling.">
        <Text>New patient</Text>
      </EmptyState>,
    );
    expect(screen.getByRole("header", { name: "No patients match “Mya”" })).toBeTruthy();
    expect(screen.getByText("Check the spelling.")).toBeTruthy();
    expect(screen.getByText("New patient")).toBeTruthy();
  });
});

describe("Notice", () => {
  it("is announced, with its title and body", async () => {
    await renderUi(
      <Notice
        tone="waiting"
        icon="cloudOff"
        title="You're offline"
        body="Saved on this phone. Syncs when you're back online."
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("You're offline")).toBeTruthy();
    expect(screen.getByText("Saved on this phone. Syncs when you're back online.")).toBeTruthy();
  });
});
