import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { NEW_ID, renderScreen, TEST_NOW, TEST_OWNER, visitRow } from "@/test/render-screen";
import { PatientNote } from "./note";
import {
  NoteSuggestionProvider,
  SUGGESTION_DELAY_MS,
  type SuggestionSource,
} from "./note-suggestion";
import {
  CHECK,
  lookup,
  P_TAPE,
  RILEY,
  ROWS,
  settingsRow,
  SOAP,
  SOAP_ID,
  TODAY,
  V_NEW,
  V_PAID,
  V_SENT,
  V_TODAY,
  WITH_PRICES,
  WITH_TODAY,
} from "./test-rows";

const mockRouter = {
  canGoBack: jest.fn<() => boolean>(() => true),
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
  mockRouter.canGoBack.mockReturnValue(true);
});

const renderNote = (rows: Record<string, unknown[]>, visitId?: string) =>
  renderScreen(<PatientNote patientId={RILEY} visitId={visitId} today={TODAY} />, rows, lookup);

const WITH_TEMPLATES = { ...ROWS, note_templates: [SOAP, CHECK] };

describe("Note editor", () => {
  describe("a plain note", () => {
    it("is titled with today's date under the patient's name, with a back arrow", async () => {
      await renderNote(ROWS);
      expect(screen.getByRole("header", { name: "Today, 12 Nov" })).toBeTruthy();
      expect(screen.getByText("Riley Example")).toBeTruthy();
      expect(screen.getByLabelText("Back to Riley Example")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Template, Blank note" })).toBeTruthy();
      expect(screen.getByPlaceholderText("How did today go?")).toBeTruthy();
    });

    it("saves the note as today's visit, says so and goes back", async () => {
      const { writes } = await renderNote(ROWS);
      await fireEvent.changeText(screen.getByLabelText("Note"), "  Walking without pain.  ");
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.sql).toContain("INSERT INTO visits");
      expect(writes[0]?.parameters.slice(0, 5)).toEqual([
        NEW_ID,
        TEST_OWNER,
        RILEY,
        "2026-11-12",
        "Walking without pain.",
      ]);
      expect((await screen.findAllByText("Note saved")).length).toBeGreaterThan(0);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it("refuses an empty note, says what to do and saves nothing", async () => {
      const { writes } = await renderNote(ROWS);
      await fireEvent.changeText(screen.getByLabelText("Note"), "   ");
      await fireEvent.press(screen.getByText("Save note"));
      expect(await screen.findByText("Write a note before saving the visit.")).toBeTruthy();
      expect(writes).toEqual([]);
      expect(mockRouter.back).not.toHaveBeenCalled();
    });

    it("saves a note on an earlier day, titled with that day", async () => {
      const { writes } = await renderNote(ROWS);
      await fireEvent.changeText(screen.getByLabelText("Note"), "Written next morning.");
      await fireEvent.press(screen.getByRole("button", { name: "Change date" }));
      expect(screen.getByLabelText("Visit date").props.value).toBe("12 Nov 2026");
      await fireEvent.changeText(screen.getByLabelText("Visit date"), "11 Nov 2026");
      expect(screen.getByRole("header", { name: "Visit on 11 Nov" })).toBeTruthy();
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.parameters[3]).toBe("2026-11-11");
    });

    it("puts the date back to today from Use today", async () => {
      await renderNote(ROWS);
      await fireEvent.press(screen.getByRole("button", { name: "Change date" }));
      await fireEvent.changeText(screen.getByLabelText("Visit date"), "11 Nov 2026");
      await fireEvent.press(screen.getByText("Use today"));
      expect(screen.queryByLabelText("Visit date")).toBeNull();
      expect(screen.getByRole("header", { name: "Today, 12 Nov" })).toBeTruthy();
    });

    it("won't save a note dated after today, and says so at the date", async () => {
      const { writes } = await renderNote(ROWS);
      await fireEvent.changeText(screen.getByLabelText("Note"), "Too soon.");
      await fireEvent.press(screen.getByRole("button", { name: "Change date" }));
      await fireEvent.changeText(screen.getByLabelText("Visit date"), "13 Nov 2026");
      await fireEvent.press(screen.getByText("Save note"));
      expect(screen.getByText("A visit can't be dated after today.")).toBeTruthy();
      expect(writes).toEqual([]);
    });

    it("calls it a note whatever people are called", async () => {
      await renderNote({
        ...ROWS,
        practice_settings: [settingsRow({ person_term: "resident" })],
      });
      expect(screen.getByText("Save note")).toBeTruthy();
    });
  });

  describe("templates", () => {
    it("starts in the default template, with a field per section", async () => {
      await renderNote(WITH_TEMPLATES);
      expect(screen.getByRole("button", { name: "Template, SOAP note" })).toBeTruthy();
      expect(screen.getByLabelText("Subjective")).toBeTruthy();
      expect(screen.getByPlaceholderText("What they tell you")).toBeTruthy();
      expect(screen.getByLabelText("Plan")).toBeTruthy();
    });

    it("saves what was written in each section with the template", async () => {
      const { writes } = await renderNote(WITH_TEMPLATES);
      await fireEvent.changeText(screen.getByLabelText("Subjective"), "Knee feels stronger.");
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.sql).toContain("INSERT INTO visits");
      expect(writes[0]?.parameters).toContain(SOAP_ID);
      expect(writes[0]?.parameters).toContain(
        JSON.stringify({ subjective: "Knee feels stronger." }),
      );
    });

    it("won't save a template with nothing written", async () => {
      const { writes } = await renderNote(WITH_TEMPLATES);
      await fireEvent.press(screen.getByText("Save note"));
      expect(screen.getByText("Write something in the note before saving.")).toBeTruthy();
      expect(writes).toEqual([]);
    });

    it("switches templates from the sheet, and to a blank note", async () => {
      await renderNote(WITH_TEMPLATES);
      expect(mockSnapToIndex).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: "Template, SOAP note" }));
      // Mounted closed, so it slides up (MAR-99).
      expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
      const sheet = within(screen.getByLabelText("Templates"));
      expect(sheet.getAllByRole("radio").map((node) => node.props.accessibilityState)).toEqual([
        { checked: true },
        { checked: false },
        { checked: false },
      ]);
      await fireEvent.press(sheet.getByText("Daily care"));
      expect(screen.queryByLabelText("Subjective")).toBeNull();
      expect(screen.getByRole("radio", { name: "Settled" })).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Template, Daily care" }));
      await fireEvent.press(within(screen.getByLabelText("Templates")).getByText("Blank note"));
      expect(screen.getByPlaceholderText("How did today go?")).toBeTruthy();
    });

    it("saves one choice and several ticked options", async () => {
      const { writes } = await renderNote({
        ...ROWS,
        note_templates: [{ ...CHECK, is_default: 1 }],
      });
      await fireEvent.press(screen.getByRole("radio", { name: "Settled" }));
      expect(screen.getByRole("radio", { name: "Settled" }).props.accessibilityState).toEqual({
        checked: true,
      });
      await fireEvent.press(screen.getByRole("checkbox", { name: "Breakfast" }));
      await fireEvent.press(screen.getByRole("checkbox", { name: "Lunch" }));
      await fireEvent.press(screen.getByRole("checkbox", { name: "Breakfast" }));
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.parameters).toContain(
        JSON.stringify({ mood: "Settled", meals: ["Lunch"] }),
      );
    });
  });

  describe("today already has a note", () => {
    it("shows today's note, and adds to it", async () => {
      const { writes } = await renderNote(WITH_TODAY);
      expect(screen.getByText("Morning session.")).toBeTruthy();
      expect(screen.getByText(/^You saved a note for this visit at/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /^Template/ })).toBeNull();
      await fireEvent.changeText(screen.getByLabelText("Added now"), "Afternoon too.");
      await fireEvent.press(screen.getByRole("button", { name: "Add to note" }));

      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.sql).toMatch(/^UPDATE visits SET note/);
      expect(writes[0]?.parameters[0]).toBe("Morning session.\n\nAfternoon too.");
      expect(writes[0]?.parameters.at(-1)).toBe(V_TODAY);
      expect((await screen.findAllByText("Added to note")).length).toBeGreaterThan(0);
    });

    it("replaces it when Replace note is chosen", async () => {
      const { writes } = await renderNote(WITH_TODAY);
      await fireEvent.press(screen.getByRole("radio", { name: "Replace note" }));
      await fireEvent.changeText(screen.getByLabelText("Added now"), "Only this.");
      await fireEvent.press(screen.getByRole("button", { name: "Replace note" }));
      await waitFor(() => expect(writes.length).toBe(1));
      expect(writes[0]?.parameters[0]).toBe("Only this.");
    });
  });

  describe("editing a visit", () => {
    it("starts from the visit's note and replaces it, keeping its items", async () => {
      const { writes } = await renderNote(WITH_PRICES, V_NEW);
      expect(screen.getByRole("header", { name: "Visit on 4 Nov" })).toBeTruthy();
      expect(screen.getByLabelText("Note").props.value).toBe("Less swelling.");
      expect(within(screen.getByLabelText("Items")).getByLabelText("Taping")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Note"), "Much less swelling.");
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() =>
        expect(writes.some((write) => write.sql.startsWith("INSERT INTO visit_items"))).toBe(true),
      );
      expect(writes[0]?.sql).toMatch(/^UPDATE visits SET note/);
      expect(writes[0]?.parameters[0]).toBe("Much less swelling.");
    });

    it("rewrites a structured visit's sections", async () => {
      const structured = {
        ...visitRow(V_NEW, RILEY, "2026-11-04", "Subjective: Sore."),
        template_id: SOAP_ID,
        sections: JSON.stringify({ subjective: "Sore." }),
      };
      const { writes } = await renderNote({ ...WITH_TEMPLATES, visits: [structured] }, V_NEW);
      expect(screen.getByLabelText("Subjective").props.value).toBe("Sore.");
      await fireEvent.changeText(screen.getByLabelText("Plan"), "Rest.");
      await fireEvent.press(screen.getByText("Save note"));
      await waitFor(() => expect(writes.length).toBeGreaterThan(0));
      expect(writes[0]?.sql).toMatch(/template_id = \?, sections = \?/);
      expect(writes[0]?.parameters).toContain(
        JSON.stringify({ subjective: "Sore.", plan: "Rest." }),
      );
    });

    it("changes the date from the Change visit date sheet", async () => {
      await renderNote(ROWS, V_NEW);
      expect(mockSnapToIndex).not.toHaveBeenCalled();
      // The screen's Change date, before the closed sheet's own.
      await fireEvent.press(screen.getAllByRole("button", { name: "Change date" })[0]!);
      expect(screen.getByText("Change visit date")).toBeTruthy();
      // Mounted closed, so it slides up (MAR-99).
      expect(mockSnapToIndex).toHaveBeenCalledTimes(1);
    });

    it("keeps an invoiced visit's date and items, and points to the invoice", async () => {
      await renderNote(ROWS, V_SENT);
      expect(screen.queryByRole("button", { name: "Change date" })).toBeNull();
      expect(
        screen.getByText("No items. This visit is on an invoice, so change its lines there."),
      ).toBeTruthy();
    });

    it("shows a note on a paid invoice read-only, with nothing to save", async () => {
      await renderNote(ROWS, V_PAID);
      expect(
        screen.getByText("This visit is on a paid invoice, so its note is locked."),
      ).toBeTruthy();
      expect(screen.getByText("First assessment.")).toBeTruthy();
      expect(screen.queryByText("Save note")).toBeNull();
      expect(screen.queryByRole("button", { name: /^Template/ })).toBeNull();
    });
  });

  describe("visit items", () => {
    const spies: { mockRestore: () => void }[] = [];
    afterEach(() => spies.splice(0).forEach((spy) => spy.mockRestore()));

    it("saves the chosen items with the note", async () => {
      spies.push(jest.spyOn(Keyboard, "isVisible").mockReturnValue(false));
      const { writes } = await renderNote(WITH_PRICES);
      await fireEvent.press(screen.getByText("+ Add item"));
      await fireEvent.press(screen.getByLabelText("Add Taping, $19.99"));
      expect(within(screen.getByLabelText("Items")).getByLabelText("Taping")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("Note"), "Taped the ankle.");
      await fireEvent.press(screen.getByText("Save note"));

      await waitFor(() => expect(writes.length).toBe(2));
      expect(writes[1]?.sql).toMatch(/^INSERT INTO visit_items/);
      expect(writes[1]?.parameters.slice(3)).toEqual([P_TAPE, "Taping", 1999, 1, 0, TEST_NOW]);
    });

    it("points to the price list when it is empty", async () => {
      await renderNote(ROWS);
      await fireEvent.press(screen.getByText("Open your price list"));
      expect(mockRouter.navigate).toHaveBeenCalledWith("/price-list");
    });
  });

  describe("suggestions", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it("shows no suggestion without a source", async () => {
      await renderNote(ROWS);
      await fireEvent(screen.getByLabelText("Note"), "focus");
      await fireEvent.changeText(screen.getByLabelText("Note"), "Knee feels");
      expect(screen.queryByRole("button", { name: "Accept suggestion" })).toBeNull();
    });

    it("asks after typing pauses, shows the suggestion and appends it when accepted", async () => {
      jest.useFakeTimers();
      const suggest = jest.fn<SuggestionSource["suggest"]>(() => Promise.resolve(" stronger."));
      await renderScreen(
        <NoteSuggestionProvider source={{ suggest }}>
          <PatientNote patientId={RILEY} today={TODAY} />
        </NoteSuggestionProvider>,
        ROWS,
        lookup,
      );
      await fireEvent(screen.getByLabelText("Note"), "focus");
      await fireEvent.changeText(screen.getByLabelText("Note"), "Knee feels");
      expect(suggest).not.toHaveBeenCalled();
      await act(async () => {
        jest.advanceTimersByTime(SUGGESTION_DELAY_MS);
        await Promise.resolve();
      });
      expect(suggest).toHaveBeenCalledTimes(1);
      expect(suggest.mock.calls[0]?.[0]).toMatchObject({
        sectionLabel: "Note",
        text: "Knee feels",
      });
      expect(screen.getByText(" stronger.", { includeHiddenElements: true })).toBeTruthy();

      await fireEvent.press(screen.getByRole("button", { name: "Accept suggestion" }));
      expect(screen.getByLabelText("Note").props.value).toBe("Knee feels stronger.");
      expect(screen.queryByRole("button", { name: "Accept suggestion" })).toBeNull();
    });
  });

  it("says so when the patient isn't there", async () => {
    await renderScreen(
      <PatientNote patientId="33333333-3333-4333-8333-333333333333" today={TODAY} />,
      ROWS,
    );
    expect(screen.getByRole("header", { name: "Not found" })).toBeTruthy();
  });
});
