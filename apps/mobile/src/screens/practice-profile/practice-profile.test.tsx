import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderScreen, TEST_NOW, TEST_OWNER } from "@/test/render-screen";
import { PracticeProfile } from "./index";

// Own fields get their IDs here; Expo's own mock returns nothing.
jest.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-0000-4000-8000-000000000001",
}));

jest.mock("expo-router", () => ({
  router: { canGoBack: () => true, back: () => undefined, replace: () => undefined },
  useIsFocused: () => true,
}));

const OWN = "eeeeeeee-0000-4000-8000-000000000001";
const SETTINGS_ROW = {
  id: OWN,
  owner_id: TEST_OWNER,
  default_tax_rate_basis_points: 500,
  updated_at: TEST_NOW,
};

const radio = (name: string) => screen.getByRole("radio", { name });
const toggle = (name: string) => screen.getByRole("switch", { name });

describe("Practice profile", () => {
  it("shows the word for people, the fields and the invoice default, with no practice type", async () => {
    await renderScreen(<PracticeProfile />, { practice_settings: [SETTINGS_ROW] });
    expect(screen.getByRole("header", { name: "Practice profile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to Settings" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Physio or rehab clinic" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Custom details" })).toBeNull();
    expect(radio("Patients").props.accessibilityState).toEqual({ checked: true });
    expect(toggle("Reason for visit").props.accessibilityState).toEqual({ checked: true });
    expect(toggle("Room and wing").props.accessibilityState).toEqual({ checked: false });
    expect(toggle("Date of birth").props.accessibilityState).toEqual({ checked: false });
    expect(radio("Per visit").props.accessibilityState).toEqual({ checked: true });
  });

  it("saves the word, the fields and an own field as chosen", async () => {
    const { writes } = await renderScreen(
      <PracticeProfile />,
      { practice_settings: [SETTINGS_ROW] },
      (sql) => (sql.includes("FROM practice_settings") ? SETTINGS_ROW : null),
    );
    await fireEvent.press(radio("Clients"));
    await fireEvent.press(toggle("Care level"));
    await fireEvent.press(screen.getByText("Add a field"));
    await fireEvent.changeText(screen.getByLabelText("Field 1 name"), "Health card");
    await fireEvent.press(toggle("Goes on invoices"));
    await fireEvent.press(screen.getByText("Save changes"));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const parameters =
      writes.find((write) => write.sql.includes("practice_settings"))?.parameters ?? [];
    expect(parameters).toContain("client");
    expect(parameters).toContain(
      JSON.stringify(["reason", "child_parents", "contact", "care_level"]),
    );
    const own = parameters.find(
      (value) => typeof value === "string" && value.includes("Health card"),
    );
    expect(JSON.parse(String(own))).toEqual([
      { id: expect.any(String), label: "Health card", show_on_invoice: true },
    ]);
    expect((await screen.findAllByText("Practice profile saved")).length).toBeGreaterThan(0);
  });

  it("saves the practice's own word with Other, after asking for it", async () => {
    const { writes } = await renderScreen(
      <PracticeProfile />,
      { practice_settings: [SETTINGS_ROW] },
      (sql) => (sql.includes("FROM practice_settings") ? SETTINGS_ROW : null),
    );
    await fireEvent.press(radio("Other"));
    await fireEvent.press(screen.getByText("Save changes"));
    expect(screen.getByText("Type the word for one person.")).toBeTruthy();
    expect(writes).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText("Word for one person"), " care  recipient ");
    await fireEvent.press(screen.getByText("Save changes"));
    await waitFor(() =>
      expect(writes.some((write) => write.sql.includes("practice_settings"))).toBe(true),
    );
    const parameters =
      writes.find((write) => write.sql.includes("practice_settings"))?.parameters ?? [];
    expect(parameters).toContain("care recipient");
    expect(parameters).toContain("care recipients");
  });

  it("asks for a name for each own field before saving", async () => {
    const { writes } = await renderScreen(<PracticeProfile />, {
      practice_settings: [SETTINGS_ROW],
    });
    await fireEvent.press(screen.getByText("Add a field"));
    await fireEvent.press(screen.getByText("Save changes"));
    expect(screen.getByText("Give each of your own fields a name, or remove it.")).toBeTruthy();
    expect(writes).toEqual([]);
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
