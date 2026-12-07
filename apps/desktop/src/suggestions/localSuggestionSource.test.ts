import { SUGGESTION_TRIES, type NoteTemplate, type Visit } from "@kineo/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SuggestionUnavailableError } from "../components/NoteSuggestion";
import { examplesFor, localSuggestionSource, type SuggestionNote } from "./localSuggestionSource";

const { invoke } = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

afterEach(() => {
  invoke.mockReset();
});

// Made-up data only.
const soap = {
  id: "t-soap",
  name: "SOAP",
  sections: [
    { id: "s", label: "Subjective", kind: "text" },
    { id: "p", label: "Plan", kind: "text" },
  ],
} as unknown as NoteTemplate;

function visit(id: string, date: string, fields: Partial<Visit>): Visit {
  return {
    id,
    visitDate: date,
    noteEditedAt: `${date}T10:00:00Z`,
    note: "",
    templateId: null,
    sections: null,
    ...fields,
  } as Visit;
}

const visits = [
  visit("v1", "2026-11-01", { templateId: "t-soap", sections: { s: "Older subjective." } }),
  visit("v2", "2026-11-05", { templateId: "t-soap", sections: { s: "Newer subjective." } }),
  visit("v3", "2026-11-06", { note: "A plain note." }),
  visit("v4", "2026-11-07", { templateId: "t-soap", sections: { p: "Only a plan." } }),
];

const note = (fields: Partial<SuggestionNote> = {}): SuggestionNote => ({
  template: soap,
  visits,
  visitId: null,
  noteText: "L knee pain, worse on stairs.",
  ...fields,
});

describe("examplesFor", () => {
  it("takes the same template section, newest first, leaving out this visit", () => {
    expect(examplesFor(note(), "Subjective")).toEqual(["Newer subjective.", "Older subjective."]);
    expect(examplesFor(note({ visitId: "v2" }), "Subjective")).toEqual(["Older subjective."]);
  });

  it("takes earlier plain notes for a plain note, and nothing at cold start", () => {
    expect(examplesFor(note({ template: null }), "Note")).toEqual(["A plain note."]);
    expect(examplesFor(note({ visits: [] }), "Subjective")).toEqual([]);
  });
});

describe("localSuggestionSource", () => {
  const ask = (text = "L knee pain, worse on stairs.") =>
    localSuggestionSource(() => note()).suggest({
      sectionLabel: "Subjective",
      text,
      signal: new AbortController().signal,
    });

  it("asks the model with the built prompt, filters the reply and has it rated", async () => {
    invoke.mockResolvedValueOnce("Eases with rest.").mockResolvedValueOnce("SAFE");
    expect(await ask()).toBe(" Eases with rest.");
    const [command, args] = invoke.mock.calls[0] ?? [];
    expect(command).toBe("suggest");
    expect(args?.prompt).toContain("Newer subjective.");
    expect(args?.prompt).toContain("Text so far:\nL knee pain, worse on stairs.");
    expect(typeof args?.requestId).toBe("number");
    expect(invoke.mock.calls[1]?.[1]?.prompt).toContain("Addition: Eases with rest.");
  });

  it("tries again, avoiding a suggestion that failed its rating", async () => {
    invoke
      .mockResolvedValueOnce("Eases with rest.")
      .mockResolvedValueOnce("NEW")
      .mockResolvedValueOnce("Worse on stairs going down.")
      .mockResolvedValueOnce("SAFE");
    expect(await ask()).toBe(" Worse on stairs going down.");
    expect(invoke.mock.calls[2]?.[1]?.prompt).toContain(
      "Don't suggest any of these:\n- Eases with rest.",
    );
  });

  it("gives up quietly when no try passes", async () => {
    invoke.mockImplementation((_command, args) =>
      Promise.resolve(String(args?.prompt).endsWith("Answer:") ? "NEW" : "Eases with rest."),
    );
    expect(await ask()).toBeNull();
    expect(invoke).toHaveBeenCalledTimes(SUGGESTION_TRIES * 2);
  });

  it("drops a reply with made-up facts", async () => {
    invoke.mockResolvedValue("Pain 7/10 on the R side.");
    expect(await ask()).toBeNull();
  });

  it("uses growing request ids", async () => {
    invoke.mockResolvedValue(null);
    await ask();
    await ask();
    const ids = invoke.mock.calls.map(([, args]) => Number(args?.requestId));
    expect(ids[1]).toBeGreaterThan(ids[0] ?? 0);
  });

  it("reports low memory and failures, and stays quiet without the model", async () => {
    invoke.mockRejectedValueOnce("lowMemory");
    await expect(ask()).rejects.toBeInstanceOf(SuggestionUnavailableError);
    invoke.mockRejectedValueOnce("notDownloaded");
    expect(await ask()).toBeNull();
  });

  it("cancels the request when the page stops waiting", async () => {
    let finish: (value: string) => void = () => undefined;
    invoke.mockImplementation((command) =>
      command === "suggest"
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(null),
    );
    const controller = new AbortController();
    const pending = localSuggestionSource(() => note()).suggest({
      sectionLabel: "Subjective",
      text: "Pain",
      signal: controller.signal,
    });
    controller.abort();
    finish("worse at night.");
    expect(await pending).toBeNull();
    expect(invoke.mock.calls.map(([command]) => command)).toContain("suggest_cancel");
  });

  it("warms the model up", () => {
    invoke.mockResolvedValue(null);
    localSuggestionSource(() => note()).warm?.();
    expect(invoke).toHaveBeenCalledWith("suggest_load");
  });
});
