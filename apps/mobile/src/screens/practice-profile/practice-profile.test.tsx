import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderScreen, TEST_NOW, TEST_OWNER } from "@/test/render-screen";
import { PracticeProfile } from "./index";

jest.mock("expo-router", () => ({
  router: { canGoBack: () => true, back: () => undefined, replace: () => undefined },
  useIsFocused: () => true,
}));

const OWN = "eeeeeeee-0000-4000-8000-000000000001";
const SETTINGS_ROW = {
  id: OWN,
  owner_id: TEST_OWNER,
  default_tax_rate_basis_points: 500,
  practice_type: "physio",
  updated_at: TEST_NOW,
};

const radio = (name: string) => screen.getByRole("radio", { name });
const toggle = (name: string) => screen.getByRole("switch", { name });

describe("Practice profile", () => {
  it("shows the kind of practice, the word for people, the fields and the invoice default", async () => {
    await renderScreen(<PracticeProfile />, { practice_settings: [SETTINGS_ROW] });
    expect(screen.getByRole("header", { name: "Practice profile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to Settings" })).toBeTruthy();
    expect(radio("Physio or rehab clinic").props.accessibilityState).toEqual({ checked: true });
    expect(radio("Patients").props.accessibilityState).toEqual({ checked: true });
    expect(toggle("Reason for visit").props.accessibilityState).toEqual({ checked: true });
    expect(toggle("Room and wing").props.accessibilityState).toEqual({ checked: false });
    expect(radio("Per visit").props.accessibilityState).toEqual({ checked: true });
  });

  it("brings a new kind of practice's words, fields and invoice default", async () => {
    await renderScreen(<PracticeProfile />, { practice_settings: [SETTINGS_ROW] });
    await fireEvent.press(radio("Care home"));
    expect(radio("Residents").props.accessibilityState).toEqual({ checked: true });
    expect(toggle("Room and wing").props.accessibilityState).toEqual({ checked: true });
    expect(radio("Monthly").props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByRole("header", { name: "Fields on each resident" })).toBeTruthy();
  });

  it("saves the profile's own choices as following the profile, and says so", async () => {
    const { writes } = await renderScreen(
      <PracticeProfile />,
      { practice_settings: [SETTINGS_ROW] },
      (sql) => (sql.includes("FROM practice_settings") ? SETTINGS_ROW : null),
    );
    await fireEvent.press(radio("Support worker"));
    await fireEvent.press(radio("Patients"));
    await fireEvent.press(screen.getByText("Save changes"));
    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0]?.sql).toContain("practice_settings");
    const parameters = writes[0]?.parameters ?? [];
    expect(parameters).toContain("support_worker");
    expect(parameters).toContain("patient");
    expect(parameters).toContain("fortnightly");
    // The support worker's own fields follow the profile: saved as null.
    expect(writes[0]?.sql).toContain("patient_field_groups");
    expect(parameters).toContain(null);
    expect(parameters).not.toContain(JSON.stringify(["reason", "contact", "contacts", "custom"]));
    expect((await screen.findAllByText("Practice profile saved")).length).toBeGreaterThan(0);
  });

  it("has nothing to save until something changes", async () => {
    const { writes } = await renderScreen(<PracticeProfile />, {
      practice_settings: [SETTINGS_ROW],
    });
    await fireEvent.press(screen.getByText("Save changes"));
    expect(writes).toEqual([]);
  });

  it("turns a field off", async () => {
    await renderScreen(<PracticeProfile />, { practice_settings: [SETTINGS_ROW] });
    await fireEvent.press(toggle("Email and phone"));
    expect(toggle("Email and phone").props.accessibilityState).toEqual({ checked: false });
  });
});
