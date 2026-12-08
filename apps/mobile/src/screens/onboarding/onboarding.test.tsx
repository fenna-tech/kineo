import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { patientRow, renderScreen, TEST_NOW, TEST_OWNER } from "@/test/render-screen";
import { OnboardingGate } from "./gate";

const mockRouter = {
  canGoBack: jest.fn<() => boolean>(),
  back: jest.fn<() => void>(),
  replace: jest.fn<(href: unknown) => void>(),
};
// jest.mock is hoisted above mockRouter, so look it up when the screen uses it.
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  useIsFocused: () => true,
}));

// gorhom's test mock ignores snapToIndex, so record it: HeroUI slides a sheet up
// (snapToIndex) only when its isOpen changes to true.
const mockSnapToIndex = jest.fn<(index: number) => void>();
jest.mock("@gorhom/bottom-sheet", () => {
  const mock = jest.requireActual<{ useBottomSheet: () => object }>("@gorhom/bottom-sheet/mock");
  return {
    ...mock,
    useBottomSheet: () => ({
      ...mock.useBottomSheet(),
      snapToIndex: (index: number) => mockSnapToIndex(index),
    }),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
});

const SETTINGS_ROW = {
  owner_id: TEST_OWNER,
  onboarded_at: TEST_NOW,
  updated_at: TEST_NOW,
};

async function show(rows: Record<string, unknown[]> = {}) {
  return renderScreen(
    <OnboardingGate>
      <Text>The app</Text>
    </OnboardingGate>,
    rows,
  );
}

const radio = (name: string) => screen.getByRole("radio", { name });
const checkbox = (name: string) => screen.getByRole("checkbox", { name });
const toggle = (name: string) => screen.getByRole("switch", { name });

describe("Onboarding gate", () => {
  it("shows onboarding instead of the app for a new account", async () => {
    await show();
    expect(screen.getByText("Who do you see?")).toBeTruthy();
    expect(screen.queryByText("The app")).toBeNull();
  });

  it("shows the app for a practice that is already set up", async () => {
    await show({ practice_settings: [SETTINGS_ROW] });
    expect(screen.getByText("The app")).toBeTruthy();
  });

  it("skips onboarding when anything is already in the practice (onboarded_at may not have synced)", async () => {
    await show({ patients: [patientRow("11111111-1111-4111-8111-111111111111", "Jordan Sample")] });
    expect(screen.getByText("The app")).toBeTruthy();

    await show({
      price_items: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          owner_id: TEST_OWNER,
          name: "Treatment",
          unit_price_cents: 9000,
          created_at: TEST_NOW,
          updated_at: TEST_NOW,
        },
      ],
    });
    expect(screen.getAllByText("The app").length).toBeGreaterThan(0);
    expect(screen.queryByText("Who do you see?")).toBeNull();
  });
});

async function toBilling(term: string, rows: Record<string, unknown[]> = {}) {
  const view = await show(rows);
  await fireEvent.press(radio(term));
  await fireEvent.press(screen.getByText("Continue"));
  // Fields shown on invoices are required, so fill them in (made-up details).
  await fireEvent.changeText(screen.getByLabelText("Full name"), "Sam Practitioner");
  await fireEvent.changeText(screen.getByLabelText("Title or certification"), "Physiotherapist");
  await fireEvent.press(screen.getByText("Continue"));
  return view;
}

describe("Onboarding", () => {
  it("starts with patients and the clinic fields, with no practice types", async () => {
    await show();
    expect(screen.queryByRole("radio", { name: "Physio or rehab clinic" })).toBeNull();
    expect(radio("Patients").props.accessibilityState.checked).toBe(true);
    expect(toggle("Email and phone").props.accessibilityState.checked).toBe(true);
    expect(toggle("Room and wing").props.accessibilityState.checked).toBe(false);
    await fireEvent.press(radio("Residents"));
    expect(screen.getByRole("header", { name: "Fields on each resident" })).toBeTruthy();
  });

  it("keeps the choices when going back", async () => {
    await show();
    await fireEvent.press(radio("Residents"));
    await fireEvent.press(toggle("Room and wing"));
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("Tell us about your practice")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Phone"), "604-555-0100");
    await fireEvent.press(screen.getByLabelText("Back to who you see"));
    expect(radio("Residents").props.accessibilityState.checked).toBe(true);
    expect(toggle("Room and wing").props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByLabelText("Phone").props.value).toBe("604-555-0100");
  });

  it("starts billing as a clinic does, using the chosen word for the person", async () => {
    await toBilling("Residents");
    await waitFor(() => expect(screen.getByText("How do you bill?")).toBeTruthy());
    expect(checkbox("Resident").props.accessibilityState.checked).toBe(true);
    expect(checkbox("Agency or funder").props.accessibilityState.checked).toBe(true);
    expect(checkbox("Family or POA").props.accessibilityState.checked).toBe(false);
    expect(radio("Per visit").props.accessibilityState.checked).toBe(true);
  });

  it("asks for at least one payer and doesn't save without one", async () => {
    const { writes } = await toBilling("Patients");
    await fireEvent.press(checkbox("Patient"));
    await fireEvent.press(checkbox("Agency or funder"));
    await fireEvent.press(screen.getByText("Finish setup"));
    expect(await screen.findByText("Choose at least one payer.")).toBeTruthy();
    expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(false);
  });

  it("finishes with the chosen setup, and says so", async () => {
    const { writes } = await toBilling("Residents");
    await fireEvent.press(radio("Fortnightly"));
    expect(screen.queryByLabelText("Create drafts on")).toBeNull();
    await fireEvent.press(checkbox("Resident"));
    await fireEvent.press(checkbox("Family or POA"));
    await fireEvent.press(screen.getByText("Finish setup"));

    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const write = writes.find((item) => item.sql.includes("practice_settings"));
    expect(write?.parameters).toContain("resident");
    expect(write?.parameters).toContain(JSON.stringify(["reason", "child_parents", "contact"]));
    expect(write?.parameters).toContain("fortnightly");
    expect(write?.parameters).toContain(JSON.stringify(["family", "funder"]));
    expect(write?.parameters).toContain(TEST_NOW);
    expect((await screen.findAllByText("You're all set")).length).toBeGreaterThan(0);
  });

  it("takes the practice's own word with Other", async () => {
    await show();
    await fireEvent.press(radio("Other"));
    await fireEvent.press(screen.getByText("Continue"));
    expect(await screen.findByText("Type the word for one person.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Word for one person"), "member");
    expect(screen.getByLabelText("Word for more than one").props.value).toBe("members");
    expect(screen.getByRole("header", { name: "Fields on each member" })).toBeTruthy();
    await fireEvent.press(screen.getByText("Continue"));
    await fireEvent.changeText(screen.getByLabelText("Full name"), "Sam Practitioner");
    await fireEvent.changeText(screen.getByLabelText("Title or certification"), "Physiotherapist");
    await fireEvent.press(screen.getByText("Continue"));
    await waitFor(() => expect(checkbox("Member").props.accessibilityState.checked).toBe(true));
  });

  it("picks the draft day for a monthly run", async () => {
    const { writes } = await toBilling("Residents");
    await fireEvent.press(radio("Monthly"));
    expect(mockSnapToIndex).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Create drafts on"));
    // Mounted closed, so it slides up (MAR-99).
    expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
    await fireEvent.press(await screen.findByRole("radio", { name: "15th of the month" }));
    expect(screen.getByLabelText("Create drafts on").props.accessibilityValue).toEqual({
      text: "15th of the month",
    });
    await fireEvent.press(screen.getByText("Finish setup"));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const write = writes.find((item) => item.sql.includes("practice_settings"));
    expect(write?.parameters).toContain(15);
  });
});
