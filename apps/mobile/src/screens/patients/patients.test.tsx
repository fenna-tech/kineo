import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen } from "@testing-library/react-native";
import { patientRow, renderScreen, TEST_NOW, TEST_OWNER } from "@/test/render-screen";
import { Patients } from "./index";

const mockRouter = {
  canGoBack: jest.fn<() => boolean>(),
  back: jest.fn<() => void>(),
  navigate: jest.fn<(href: unknown) => void>(),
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

const ROWS = {
  patients: [
    patientRow("11111111-1111-4111-8111-111111111111", "Riley Example", "Knee pain"),
    patientRow("22222222-2222-4222-8222-222222222222", "Alex Sample"),
  ],
};

describe("Patients", () => {
  it("lists everyone A–Z with their reason for visit", async () => {
    await renderScreen(<Patients />, ROWS);
    expect(screen.getByRole("header", { name: "Patients" })).toBeTruthy();
    const names = screen.getAllByText(/Example|Sample/).map((node) => node.props.children);
    expect(names).toEqual(["Alex Sample", "Riley Example"]);
    expect(screen.getByText("Knee pain")).toBeTruthy();
  });

  it("opens a patient when their row is tapped", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.press(screen.getByText("Riley Example"));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/patient/[id]",
      params: { id: "11111111-1111-4111-8111-111111111111" },
    });
  });

  it("narrows the list as you type", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.changeText(screen.getByLabelText("Search patients"), "ril");
    expect(screen.getByText("Riley Example")).toBeTruthy();
    expect(screen.queryByText("Alex Sample")).toBeNull();
  });

  it("offers to add the name when nobody matches", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.changeText(screen.getByLabelText("Search patients"), " Jordan Test ");
    expect(screen.getByRole("header", { name: "No patients match “Jordan Test”" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "New patient named “Jordan Test”" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith({
      pathname: "/patient/new",
      params: { name: "Jordan Test" },
    });
  });

  it("clears the search from the no-match state", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.changeText(screen.getByLabelText("Search patients"), "Nobody Example");
    await fireEvent.press(screen.getByText("Clear search"));
    expect(screen.queryByRole("header", { name: /No patients match/ })).toBeNull();
  });

  it("gives the search field's clear button a 44 px touch target", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.changeText(screen.getByLabelText("Search patients"), "Ri");
    const clear = screen.getByRole("button", { name: "Clear search" });
    // HeroUI draws it 24 px square; 10 px of slop on each side makes 44.
    expect(clear.props.hitSlop).toBe(10);
    await fireEvent.press(clear);
    expect(screen.getByLabelText("Search patients").props.value).toBe("");
  });

  it("opens New patient from the + beside the title", async () => {
    await renderScreen(<Patients />, ROWS);
    await fireEvent.press(screen.getByRole("button", { name: "Add patient" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/patient/new");
  });

  it("says so when there are no patients yet", async () => {
    await renderScreen(<Patients />);
    expect(screen.getByText("No patients yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add patient" })).toBeTruthy();
  });

  it("shows who each person is billed through: their funding, or Self-pay", async () => {
    const typeId = "cccccccc-0000-4000-8000-000000000001";
    await renderScreen(<Patients today={new Date(2026, 10, 12)} />, {
      ...ROWS,
      funding_types: [
        {
          id: typeId,
          owner_id: TEST_OWNER,
          name: "Autism Funding",
          recipient_name: "Example Branch",
          recipient_address: "PO Box 1",
          details: JSON.stringify([]),
          created_at: TEST_NOW,
          updated_at: TEST_NOW,
        },
      ],
      patient_fundings: [
        {
          id: "cccccccc-0000-4000-8000-000000000003",
          owner_id: TEST_OWNER,
          patient_id: "11111111-1111-4111-8111-111111111111",
          funding_type_id: typeId,
          detail_values: JSON.stringify({}),
          period_start: "2026-04-01",
          period_end: "2027-03-31",
          ended_on: null,
          created_at: TEST_NOW,
          updated_at: TEST_NOW,
        },
      ],
    });
    expect(screen.getByLabelText("Autism Funding")).toBeTruthy();
    expect(screen.getAllByLabelText("Self-pay")).toHaveLength(1);
  });

  it("uses the practice's word for the people it sees", async () => {
    await renderScreen(<Patients />, {
      ...ROWS,
      practice_settings: [
        {
          id: "99999999-0000-4000-8000-000000000001",
          owner_id: TEST_OWNER,
          practice_type: "care_home",
          person_term: "resident",
          created_at: TEST_NOW,
          updated_at: TEST_NOW,
        },
      ],
    });
    expect(screen.getByRole("header", { name: "Residents" })).toBeTruthy();
    expect(screen.getByLabelText("Search residents")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add resident" })).toBeTruthy();
  });

  it("shows a patient added elsewhere straight away", async () => {
    const { setRows } = await renderScreen(<Patients />);
    await setRows(ROWS);
    expect(screen.getByText("Alex Sample")).toBeTruthy();
    expect(screen.queryByText("No patients yet")).toBeNull();
  });
});
