import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PracticeStoreProvider, usePracticeData } from "../data/PracticeStoreProvider";
import { NoteEditor } from "./NoteEditor";
import {
  NoteSuggestionProvider,
  SUGGESTION_DELAY_MS,
  type SuggestionSource,
} from "./NoteSuggestion";
import { TestStore } from "../test/testStore";
import { NOTE_SUGGESTIONS_STORAGE_KEY } from "./NoteSuggestionsSection";

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => false }));

const morgan = "5eed0000-0000-4000-8000-000000000201";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date(2026, 10, 12, 10, 42));
});
afterEach(() => {
  vi.useRealTimers();
});

function Editor({ onTemplateChange }: { onTemplateChange?: (id: string | null) => void }) {
  const { patients, noteTemplates } = usePracticeData();
  const patient = patients.find((candidate) => candidate.id === morgan);
  const soap = noteTemplates.find((template) => template.isDefault);
  if (!patient || !soap) throw new Error("Demo data is missing");
  return (
    <NoteEditor
      patient={patient}
      visit={null}
      noteWord="note"
      templates={noteTemplates}
      templateId={soap.id}
      onTemplateChange={onTemplateChange ?? (() => undefined)}
      onMenuOpenChange={() => undefined}
      onDone={() => undefined}
      onDiscard={() => undefined}
    />
  );
}

function setup(source: SuggestionSource | null) {
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  render(
    <MemoryRouter>
      <PracticeStoreProvider store={new TestStore()}>
        <NoteSuggestionProvider source={source}>
          <Editor />
        </NoteSuggestionProvider>
      </PracticeStoreProvider>
    </MemoryRouter>,
  );
  return user;
}

const source: SuggestionSource = { suggest: () => Promise.resolve(" and improving.") };

async function typeAndWait(user: ReturnType<typeof setup>, text: string) {
  await user.type(screen.getByRole("textbox", { name: "Assessment" }), text);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SUGGESTION_DELAY_MS + 50);
  });
}

describe("NoteEditor suggestions", () => {
  it("shows no hint without a suggestion source", async () => {
    const user = setup(null);
    await typeAndWait(user, "Good progress");
    expect(screen.queryByText("to accept")).toBeNull();
  });

  it("shows the hint under the focused field, and Tab accepts the suggestion", async () => {
    const user = setup(source);
    await typeAndWait(user, "Good progress");
    expect(screen.getByText("to accept")).toBeTruthy();
    await user.keyboard("{Tab}");
    expect(screen.getByRole("textbox", { name: "Assessment" })).toHaveProperty(
      "value",
      "Good progress and improving.",
    );
    expect(screen.queryByText("to accept")).toBeNull();
  });

  it("dismisses the suggestion with Esc and leaves the text alone", async () => {
    const user = setup(source);
    await typeAndWait(user, "Good progress");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("to accept")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Assessment" })).toHaveProperty(
      "value",
      "Good progress",
    );
  });

  it("hides the hint when the field loses focus", async () => {
    const user = setup(source);
    await typeAndWait(user, "Good progress");
    await user.click(screen.getByRole("textbox", { name: "Plan" }));
    expect(screen.queryByText("to accept")).toBeNull();
  });
});

describe("NoteEditor keys", () => {
  const box = () => screen.getByRole("textbox", { name: "Assessment" });

  it("types a tab when no suggestion is showing", async () => {
    const user = setup(null);
    await user.type(box(), "Good{Tab}progress");
    expect(box()).toHaveProperty("value", "Good\tprogress");
    expect(document.activeElement).toBe(box());
  });

  it("replaces a selection with the tab and leaves the caret after it", async () => {
    const user = setup(null);
    await user.type(box(), "Good progress");
    const field = box() as HTMLTextAreaElement;
    field.setSelectionRange(4, 13);
    await user.keyboard("{Tab}");
    expect(field.value).toBe("Good\t");
    expect(field.selectionStart).toBe(5);
    await user.keyboard("x");
    expect(field.value).toBe("Good\tx");
  });

  it("moves to the next field with Esc then Tab, and back with Shift+Tab", async () => {
    const user = setup(null);
    await user.click(box());
    await user.keyboard("{Escape}{Tab}");
    expect(document.activeElement).not.toBe(box());
    expect(box()).toHaveProperty("value", "");
    await user.click(box());
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement).not.toBe(box());
    expect(box()).toHaveProperty("value", "");
  });

  it("starts a new line with Enter and doesn't save", async () => {
    const user = setup(null);
    await user.type(box(), "Good{Enter}progress");
    expect(box()).toHaveProperty("value", "Good\nprogress");
    expect(screen.queryByText("Note saved")).toBeNull();
  });
});

describe("NoteEditor with the on-device model", () => {
  afterEach(() => {
    window.localStorage.removeItem(NOTE_SUGGESTIONS_STORAGE_KEY);
    invoke.mockReset();
  });

  it("asks the model only while note suggestions are switched on", async () => {
    invoke.mockImplementation((_command, args) =>
      Promise.resolve(
        typeof args?.prompt === "string" && args.prompt.endsWith("Answer:")
          ? "SAFE"
          : "and improving.",
      ),
    );
    let user = setup(null);
    await typeAndWait(user, "Good progress");
    expect(invoke).not.toHaveBeenCalled();

    document.body.innerHTML = "";
    window.localStorage.setItem(NOTE_SUGGESTIONS_STORAGE_KEY, "on");
    user = setup(null);
    await typeAndWait(user, "Good progress");
    expect(invoke.mock.calls.map(([command]) => command)).toEqual([
      "suggest_load",
      "suggest",
      "suggest",
    ]);
    expect(screen.getByText("to accept")).toBeTruthy();
  });
});
