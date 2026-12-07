import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { patientRow, renderScreen, TEST_NOW, visitRow } from "@/test/render-screen";
import { nextDraftDay, Patient } from "./index";
import {
  ALL_INVOICED,
  CHECK,
  ENDED_ID,
  FUNDING_ID,
  fundingRow,
  fundingTypeRow,
  gone,
  I_PAID,
  I_SENT,
  lookup,
  OTHER,
  PATIENTS,
  RILEY,
  ROWS,
  settingsRow,
  TODAY,
  V_NEW,
  WITH_FUNDING,
  WITH_PRICES,
} from "./test-rows";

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

// gorhom's test mock ignores snapToIndex and close, so record them: HeroUI slides a
// sheet up (snapToIndex) only when its isOpen changes to true, and down (close) after.
const mockSnapToIndex = jest.fn<(index: number) => void>();
const mockClose = jest.fn<() => void>();
jest.mock("@gorhom/bottom-sheet", () => {
  const mock = jest.requireActual<{ useBottomSheet: () => object }>("@gorhom/bottom-sheet/mock");
  return {
    ...mock,
    useBottomSheet: () => ({
      ...mock.useBottomSheet(),
      snapToIndex: (index: number) => mockSnapToIndex(index),
      close: () => mockClose(),
    }),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
});

const renderPatient = (rows: Record<string, unknown[]>, id = RILEY) =>
  renderScreen(<Patient patientId={id} today={TODAY} />, rows, lookup);

/** Opens the sheet for the visit on `day` ("4 Nov"). */
async function openVisit(day: string) {
  await fireEvent.press(screen.getByRole("button", { name: new RegExp(`^Visit on ${day},`) }));
}

describe("Patient", () => {
  it("shows the name, when they were last seen and why, with a back arrow and Edit", async () => {
    await renderPatient(ROWS);
    expect(screen.getByRole("header", { name: "Riley Example" })).toBeTruthy();
    expect(screen.getByText("Last visit 4 Nov · Knee pain")).toBeTruthy();
    expect(screen.getByLabelText("Back to Patients")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit details" })).toBeTruthy();
  });

  it("shows Self-pay, and Not invoiced only on the visits while they're listed", async () => {
    await renderPatient(ROWS);
    expect(screen.getByLabelText("Self-pay")).toBeTruthy();
    // The Visits tab lists both waiting visits with their own tag, so none under the name.
    expect(screen.getAllByLabelText("Not invoiced")).toHaveLength(2);
    expect(within(screen.getByLabelText("Visits")).getAllByLabelText("Not invoiced")).toHaveLength(
      2,
    );
  });

  it("shows Not invoiced under the name on a tab that doesn't list the visits", async () => {
    await renderPatient(ROWS);
    await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
    expect(screen.queryByLabelText("Visits")).toBeNull();
    expect(screen.getAllByLabelText("Not invoiced")).toHaveLength(1);
  });

  it("shows the funding instead of Self-pay, and no Not invoiced once all are invoiced", async () => {
    await renderPatient({ ...WITH_FUNDING, visits: ALL_INVOICED.visits });
    expect(screen.getByLabelText("Autism Funding")).toBeTruthy();
    expect(screen.queryByLabelText("Self-pay")).toBeNull();
    expect(screen.queryByLabelText("Not invoiced")).toBeNull();
  });

  it("has Visits, Details and Invoices tabs, starting on Visits", async () => {
    await renderPatient(ROWS);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.props.accessibilityState)).toEqual([
      { selected: true },
      { selected: false },
      { selected: false },
    ]);
    expect(screen.getByRole("tab", { name: "Visits" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Details" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Invoices" })).toBeTruthy();
  });

  it("lists only this patient's visits, newest first, with status and a line of the note", async () => {
    await renderPatient(ROWS);
    const visits = within(screen.getByLabelText("Visits"));
    expect(visits.queryByText("Someone else's note.")).toBeNull();
    expect(visits.getAllByRole("button").map((node) => node.props.accessibilityLabel)).toEqual([
      "Visit on 4 Nov, Less swelling.",
      "Visit on 28 Oct, Started exercises.",
      "Visit on 14 Oct, Taped the knee.",
      "Visit on 1 Oct, First assessment.",
    ]);
    expect(visits.getAllByLabelText("Not invoiced")).toHaveLength(2);
    expect(visits.getByLabelText("Waiting on payment")).toBeTruthy();
    expect(visits.getByLabelText("Paid")).toBeTruthy();
    expect(visits.getByText("Less swelling.").props.numberOfLines).toBe(1);
  });

  it("calls today's visit Today", async () => {
    await renderPatient({
      ...ROWS,
      visits: [
        ...ROWS.visits,
        visitRow("aaaaaaaa-0000-4000-8000-00000000000a", RILEY, "2026-11-12", "Now."),
      ],
    });
    expect(screen.getByRole("button", { name: "Today, 12 Nov, Now." })).toBeTruthy();
    expect(within(screen.getByLabelText("Visits")).getByText("Today")).toBeTruthy();
  });

  it("says there are no visits yet for a new patient", async () => {
    await renderPatient({ ...ROWS, visits: [] });
    expect(screen.getByText("No visits yet. Tap New note to write the first.")).toBeTruthy();
  });

  it("shows a visit saved elsewhere straight away", async () => {
    const { setRows } = await renderPatient({ ...ROWS, visits: [] });
    await setRows(ROWS);
    expect(screen.getByRole("button", { name: /^Visit on 4 Nov,/ })).toBeTruthy();
  });

  describe("pinned buttons", () => {
    it("pins New note and Create invoice (N) while visits wait to be invoiced", async () => {
      await renderPatient(ROWS);
      await fireEvent.press(screen.getByRole("button", { name: "Create invoice (2)" }));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/new-invoice/[patientId]",
        params: { patientId: RILEY },
      });
      await fireEvent.press(screen.getByRole("button", { name: "New note" }));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/note/[patientId]",
        params: { patientId: RILEY },
      });
    });

    it("pins only New note once every visit is invoiced", async () => {
      await renderPatient(ALL_INVOICED);
      expect(screen.getByRole("button", { name: "New note" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Create invoice/ })).toBeNull();
    });
  });

  describe("visit sheet", () => {
    it("offers Edit note, Change date and Delete visit on a visit not on an invoice", async () => {
      await renderPatient(ROWS);
      await openVisit("4 Nov");
      const actions = within(screen.getByLabelText("Visit actions"));
      expect(actions.getAllByRole("button").map((node) => node.props.children)).toHaveLength(3);
      expect(actions.getByText("Edit note")).toBeTruthy();
      expect(actions.getByText("Change date")).toBeTruthy();
      expect(actions.getByText("Delete visit")).toBeTruthy();
      expect(screen.getByText("Visit on 4 Nov")).toBeTruthy();
    });

    it("opens the note editor on that visit from Edit note", async () => {
      await renderPatient(ROWS);
      await openVisit("4 Nov");
      await fireEvent.press(screen.getByText("Edit note"));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/note/[patientId]",
        params: { patientId: RILEY, visit: V_NEW },
      });
      expect(mockClose).toHaveBeenCalledTimes(1);
    });

    it("offers Open invoice instead of Change date and Delete on an invoiced visit", async () => {
      await renderPatient(ROWS);
      await openVisit("14 Oct");
      const actions = within(screen.getByLabelText("Visit actions"));
      expect(actions.queryByText("Change date")).toBeNull();
      expect(actions.queryByText("Delete visit")).toBeNull();
      expect(actions.getByText("Edit note")).toBeTruthy();
      await fireEvent.press(actions.getByText("Open invoice"));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/invoice/[id]",
        params: { id: I_SENT },
      });
    });

    it("only lets a note on a paid invoice be viewed", async () => {
      await renderPatient(ROWS);
      await openVisit("1 Oct");
      expect(screen.getByText("Paid · note locked")).toBeTruthy();
      expect(screen.getByText("View note")).toBeTruthy();
      expect(screen.queryByText("Edit note")).toBeNull();
    });

    it("changes the date of a visit from the Change visit date sheet", async () => {
      const { writes } = await renderPatient(ROWS);
      await openVisit("4 Nov");
      await fireEvent.press(
        within(screen.getByLabelText("Visit actions")).getByText("Change date"),
      );
      expect(screen.getByText("Change visit date")).toBeTruthy();
      expect(screen.getByText("Typed like 11 Nov 2026")).toBeTruthy();
      expect(screen.getByLabelText("Visit date").props.value).toBe("4 Nov 2026");
      await fireEvent.changeText(screen.getByLabelText("Visit date"), "3 Nov 2026");
      await fireEvent.press(screen.getAllByRole("button", { name: "Change date" }).at(-1)!);
      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.sql).toMatch(/^UPDATE visits SET visit_date/);
      expect(writes[0]?.parameters).toEqual(["2026-11-03", TEST_NOW, V_NEW]);
      expect((await screen.findAllByText("Visit date changed")).length).toBeGreaterThan(0);
    });

    it("won't move a visit after today, and says so at the date", async () => {
      const { writes } = await renderPatient(ROWS);
      await openVisit("4 Nov");
      await fireEvent.press(
        within(screen.getByLabelText("Visit actions")).getByText("Change date"),
      );
      await fireEvent.changeText(screen.getByLabelText("Visit date"), "13 Nov 2026");
      await fireEvent.press(screen.getAllByRole("button", { name: "Change date" }).at(-1)!);
      expect(screen.getByText("A visit can't be dated after today.")).toBeTruthy();
      expect(writes).toEqual([]);
    });

    it("deletes a visit that isn't on an invoice, with Undo that stays", async () => {
      const { writes } = await renderPatient(ROWS);
      await openVisit("4 Nov");
      await fireEvent.press(screen.getByText("Delete visit"));
      await waitFor(() => expect(writes.length).toBe(2));
      expect(writes[0]?.sql).toMatch(/^DELETE FROM visit_items/);
      expect(writes[1]?.sql).toBe("DELETE FROM visits WHERE id = ?");
      expect(writes[1]?.parameters).toEqual([V_NEW]);
      expect((await screen.findAllByText("Visit deleted")).length).toBeGreaterThan(0);
      expect(screen.getAllByText("Undo").length).toBeGreaterThan(0);
    });

    it("puts a deleted visit and its items back with Undo", async () => {
      const { writes } = await renderScreen(
        <Patient patientId={RILEY} today={TODAY} />,
        WITH_PRICES,
        gone,
      );
      await openVisit("4 Nov");
      await fireEvent.press(screen.getByText("Delete visit"));
      const [undo] = await screen.findAllByText("Undo");
      if (!undo) throw new Error("The toast has no Undo.");
      await fireEvent.press(undo);
      await waitFor(() =>
        expect(writes.some((write) => write.sql.startsWith("INSERT INTO visits"))).toBe(true),
      );
      const names = writes
        .filter((write) => write.sql.startsWith("INSERT INTO visit_items"))
        .map((write) => write.parameters[4]);
      expect(names).toEqual(["Initial assessment", "Taping"]);
    });
  });

  describe("Details tab", () => {
    it("shows the reason for visit and contact details", async () => {
      await renderPatient({
        ...ROWS,
        patients: [{ ...PATIENTS[0], email: "riley@example.com", phone: "604-555-0100" }],
      });
      await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
      const details = within(screen.getByLabelText("Details"));
      expect(details.getByText("Knee pain")).toBeTruthy();
      expect(details.getByText("riley@example.com")).toBeTruthy();
      expect(details.getByText("604-555-0100")).toBeTruthy();
    });

    it("shows a Billing card with the funding, its number and its period", async () => {
      await renderPatient(WITH_FUNDING);
      await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
      const billing = within(screen.getByLabelText("Billing"));
      expect(billing.getByText("Autism Funding")).toBeTruthy();
      expect(billing.getByText("4821")).toBeTruthy();
      expect(billing.getByText(/1 Apr 2026/)).toBeTruthy();
    });

    it("says a patient with no funding is self-pay, and shows ended fundings", async () => {
      await renderPatient({
        ...WITH_FUNDING,
        patient_fundings: [
          fundingRow(FUNDING_ID, { period_end: "2026-10-31" }),
          fundingRow(ENDED_ID, { ended_on: "2026-11-01", period_end: null }),
        ],
      });
      await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
      const billing = within(screen.getByLabelText("Billing"));
      expect(billing.getByText("Invoices go to Riley Example.")).toBeTruthy();
      expect(billing.getByText("Ended 31 Oct 2026")).toBeTruthy();
      expect(billing.getByText("Ended 1 Nov 2026")).toBeTruthy();
    });

    it("opens the funding form to add a funding, or to edit one", async () => {
      await renderPatient(WITH_FUNDING);
      await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
      await fireEvent.press(screen.getByRole("button", { name: "Add funding" }));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/patient-funding/[patientId]",
        params: { patientId: RILEY },
      });
      await fireEvent.press(screen.getByRole("button", { name: "Edit Autism Funding" }));
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/patient-funding/[patientId]",
        params: { patientId: RILEY, fundingId: FUNDING_ID },
      });
    });

    it("shows another patient's funding nowhere on this screen", async () => {
      await renderPatient({
        ...WITH_FUNDING,
        patient_fundings: [fundingRow(FUNDING_ID, { patient_id: OTHER })],
      });
      expect(screen.queryByLabelText(fundingTypeRow.name)).toBeNull();
    });
  });

  describe("Invoices tab", () => {
    it("lists this patient's invoices, newest first, and opens one", async () => {
      await renderPatient(ROWS);
      await fireEvent.press(screen.getByRole("tab", { name: "Invoices" }));
      const invoices = within(screen.getByLabelText("Invoices"));
      const rows = invoices.getAllByRole("button");
      expect(rows).toHaveLength(2);
      expect(invoices.getByLabelText("Paid")).toBeTruthy();
      expect(invoices.getByLabelText("Waiting on payment")).toBeTruthy();
      await fireEvent.press(rows[1]!);
      expect(mockRouter.navigate).toHaveBeenLastCalledWith({
        pathname: "/invoice/[id]",
        params: { id: I_PAID },
      });
    });

    it("says when there are no invoices yet", async () => {
      await renderPatient({ ...ROWS, invoices: [] });
      await fireEvent.press(screen.getByRole("tab", { name: "Invoices" }));
      expect(screen.getByText("No invoices yet. Create one from the visits.")).toBeTruthy();
    });
  });

  describe("care home", () => {
    const CARE = {
      ...ROWS,
      note_templates: [CHECK],
      practice_settings: [
        settingsRow({
          person_term: "resident",
          patient_field_groups: JSON.stringify(["room", "stay_dates", "contacts"]),
          invoice_frequency: "monthly",
          draft_day: 1,
        }),
      ],
      patients: [
        {
          ...patientRow(RILEY, "Margaret Example"),
          profile_details: JSON.stringify({
            room: "12",
            wing: "East",
            admittedOn: "2024-03-14",
            contacts: [
              {
                id: "77777777-0000-4000-8000-000000000001",
                name: "Susan Example",
                relationship: "Daughter",
                phone: "604-555-0119",
                poa: true,
                billTo: true,
              },
            ],
          }),
        },
      ],
      visits: [
        {
          ...visitRow("aaaaaaaa-0000-4000-8000-00000000000b", RILEY, "2026-11-12", "Ate lunch."),
          template_id: CHECK.id,
        },
      ],
    };

    it("shows the room, wing and stay, Recurring, the POA and the next invoice", async () => {
      await renderPatient(CARE);
      expect(screen.getByText("Room 12 · East wing · since 14 Mar 2024")).toBeTruthy();
      expect(screen.getByLabelText("Recurring")).toBeTruthy();
      expect(screen.getByLabelText("Back to Residents")).toBeTruthy();
      expect(
        screen.getByRole("button", {
          name: "Susan Example, Daughter · POA · 604-555-0119",
        }),
      ).toBeTruthy();
      await fireEvent.press(
        screen.getByRole("button", {
          name: "Next invoice 1 Dec, Monthly · Bill to Susan Example",
        }),
      );
      expect(mockRouter.navigate).toHaveBeenLastCalledWith("/ready-to-invoice");
    });

    it("lists notes by template, with New note pinned alone", async () => {
      await renderPatient(CARE);
      expect(screen.getByRole("tab", { name: "Visits" })).toBeTruthy();
      expect(screen.getByText("Daily care")).toBeTruthy();
      expect(screen.getByRole("button", { name: "New note" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Create invoice/ })).toBeNull();
    });

    it("lists the contacts on the Details tab", async () => {
      await renderPatient(CARE);
      await fireEvent.press(screen.getByRole("button", { name: /^Susan Example,/ }));
      const contacts = within(screen.getByLabelText("Family and POA"));
      expect(contacts.getByText("Daughter · Power of attorney")).toBeTruthy();
    });
  });

  it("says so when the patient isn't there", async () => {
    await renderScreen(<Patient patientId="33333333-3333-4333-8333-333333333333" />, ROWS);
    expect(screen.getByRole("header", { name: "Patient not found" })).toBeTruthy();
    expect(screen.getByLabelText("Back")).toBeTruthy();
  });

  // HeroUI's sheet only slides up when isOpen changes to true, so one mounted open
  // never appears (MAR-99): each must be mounted closed, then opened.
  describe("sheets slide up", () => {
    it("opens Edit details from Edit at the top", async () => {
      await renderPatient(ROWS);
      expect(mockSnapToIndex).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByLabelText("Edit details"));
      await waitFor(() => expect(mockSnapToIndex).toHaveBeenCalledTimes(1));
    });

    it("opens Edit details from Edit on the Details tab", async () => {
      await renderPatient(ROWS);
      await fireEvent.press(screen.getByRole("tab", { name: "Details" }));
      expect(mockSnapToIndex).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: "Edit" }));
      await waitFor(() => expect(mockSnapToIndex).toHaveBeenCalledTimes(1));
    });

    it("opens a visit's sheet, then hands off to Change date", async () => {
      await renderPatient(ROWS);
      await openVisit("4 Nov");
      expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
      await fireEvent.press(
        within(screen.getByLabelText("Visit actions")).getByText("Change date"),
      );
      // The visit's sheet slides down and Change visit date slides up.
      expect(mockClose).toHaveBeenCalledTimes(1);
      expect(mockSnapToIndex).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText("Visit date").props.value).toBe("4 Nov 2026");
    });

    it("closes a visit's sheet on Delete visit, and opens it again", async () => {
      await renderPatient(ROWS);
      await openVisit("4 Nov");
      await fireEvent.press(screen.getByText("Delete visit"));
      expect(mockClose).toHaveBeenCalledTimes(1);
      await openVisit("14 Oct");
      expect(mockSnapToIndex).toHaveBeenCalledTimes(2);
    });
  });

  describe("Edit details", () => {
    it("corrects the name and reason, renames drafts billed to them, and says so", async () => {
      const { writes } = await renderPatient(ROWS);
      await fireEvent.press(screen.getByLabelText("Edit details"));
      expect(screen.getByLabelText("Full name").props.value).toBe("Riley Example");
      await fireEvent.changeText(screen.getByLabelText("Full name"), "Riley Examples");
      await fireEvent.changeText(screen.getByLabelText("Reason for visit (optional)"), "Knee");
      await fireEvent.press(screen.getByText("Save details"));

      await waitFor(() => expect(writes.length).toBe(3));
      expect(writes[0]?.sql).toMatch(/^UPDATE patients SET\s+full_name/);
      expect(writes[0]?.parameters.slice(0, 2)).toEqual(["Riley Examples", "Knee"]);
      expect(writes[0]?.parameters.slice(-2)).toEqual([TEST_NOW, RILEY]);
      expect(writes[1]?.sql).toMatch(/^UPDATE invoices SET\s+bill_to_name/);
      expect(writes[2]?.sql).toMatch(/^UPDATE invoices SET\s+patient_details/);
      expect((await screen.findAllByText("Patient updated")).length).toBeGreaterThan(0);
    });

    it("won't save without a name, and says what to do", async () => {
      const { writes } = await renderPatient(ROWS);
      await fireEvent.press(screen.getByLabelText("Edit details"));
      await fireEvent.changeText(screen.getByLabelText("Full name"), "  ");
      await fireEvent.press(screen.getByText("Save details"));
      expect(screen.getByText("Add the patient's name.")).toBeTruthy();
      expect(writes).toEqual([]);
    });
  });
});

describe("nextDraftDay", () => {
  it("is this month's draft day until it has passed, then next month's", () => {
    expect(nextDraftDay("2026-11-12", 15)).toBe("2026-11-15");
    expect(nextDraftDay("2026-11-12", 1)).toBe("2026-12-01");
    expect(nextDraftDay("2026-11-12", 12)).toBe("2026-12-12");
    expect(nextDraftDay("2026-12-20", 1)).toBe("2027-01-01");
  });
});
