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

beforeEach(() => {
  jest.clearAllMocks();
});

const SETTINGS_ROW = {
  owner_id: TEST_OWNER,
  practice_type: "physio",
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

describe("Onboarding gate", () => {
  it("shows onboarding instead of the app for a new account", async () => {
    await show();
    expect(screen.getByText("What kind of practice is this?")).toBeTruthy();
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
    expect(screen.queryByText("What kind of practice is this?")).toBeNull();
  });
});

async function toBilling(type: string, rows: Record<string, unknown[]> = {}) {
  const view = await show(rows);
  await fireEvent.press(radio(type));
  await fireEvent.press(screen.getByText("Continue"));
  // Fields shown on invoices are required, so fill them in (made-up details).
  await fireEvent.changeText(screen.getByLabelText("Full name"), "Sam Practitioner");
  await fireEvent.changeText(screen.getByLabelText("Title or certification"), "Physiotherapist");
  await fireEvent.press(screen.getByText("Continue"));
  return view;
}

describe("Onboarding", () => {
  it("shows what each kind of practice changes as it's selected", async () => {
    await show();
    expect(screen.getByText("We'll use the right words, fields and invoice setup.")).toBeTruthy();
    expect(radio("Physio or rehab clinic").props.accessibilityState.checked).toBe(true);
    expect(screen.getByText("For a physio or rehab clinic")).toBeTruthy();
    expect(screen.getByText("Residents · daily care notes · monthly invoices")).toBeTruthy();

    await fireEvent.press(radio("Care home"));
    expect(radio("Care home").props.accessibilityState.checked).toBe(true);
    expect(radio("Physio or rehab clinic").props.accessibilityState.checked).toBe(false);
    expect(screen.getByText("For a care home")).toBeTruthy();
    expect(screen.getByText(/^Residents get room, admission date/)).toBeTruthy();
  });

  it("starts how you bill from the chosen kind of practice, and keeps it when going back", async () => {
    await show();
    await fireEvent.press(radio("Care home"));
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("Tell us about your practice")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Phone"), "604-555-0100");
    await fireEvent.press(screen.getByLabelText("Back to kind of practice"));
    expect(radio("Care home").props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByLabelText("Phone").props.value).toBe("604-555-0100");
  });

  it("defaults the payers and how often to the kind of practice, using its word for the person", async () => {
    await toBilling("Care home");
    await waitFor(() => expect(screen.getByText("How do you bill?")).toBeTruthy());
    expect(checkbox("Resident").props.accessibilityState.checked).toBe(false);
    expect(checkbox("Family or POA").props.accessibilityState.checked).toBe(true);
    expect(checkbox("Agency or funder").props.accessibilityState.checked).toBe(true);
    expect(checkbox("Facility").props.accessibilityState.checked).toBe(true);
    expect(radio("Monthly").props.accessibilityState.checked).toBe(true);
    expect(screen.getByLabelText("Create drafts on")).toBeTruthy();
  });

  it("asks for at least one payer and doesn't save without one", async () => {
    const { writes } = await toBilling("Physio or rehab clinic");
    await fireEvent.press(checkbox("Patient"));
    await fireEvent.press(checkbox("Agency or funder"));
    await fireEvent.press(screen.getByText("Finish setup"));
    expect(
      await screen.findByText(
        "Choose at least one payer, or go back and pick a different kind of practice.",
      ),
    ).toBeTruthy();
    expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(false);
  });

  it("finishes with the chosen setup, and says so", async () => {
    const { writes } = await toBilling("Care home");
    await fireEvent.press(radio("Fortnightly"));
    expect(screen.queryByLabelText("Create drafts on")).toBeNull();
    await fireEvent.press(checkbox("Facility"));
    await fireEvent.press(screen.getByText("Finish setup"));

    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const write = writes.find((item) => item.sql.includes("practice_settings"));
    expect(write?.parameters).toContain("care_home");
    expect(write?.parameters).toContain("fortnightly");
    expect(write?.parameters).toContain(JSON.stringify(["family", "funder"]));
    expect(write?.parameters).toContain(TEST_NOW);
    expect((await screen.findAllByText("You're all set")).length).toBeGreaterThan(0);
  });

  it("picks the draft day for a monthly run", async () => {
    const { writes } = await toBilling("Care home");
    await fireEvent.press(screen.getByLabelText("Create drafts on"));
    await fireEvent.press(await screen.findByRole("radio", { name: "15th of the month" }));
    expect(screen.getByText("15th of the month")).toBeTruthy();
    await fireEvent.press(screen.getByText("Finish setup"));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const write = writes.find((item) => item.sql.includes("practice_settings"));
    expect(write?.parameters).toContain(15);
  });
});
