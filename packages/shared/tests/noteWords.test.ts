import { describe, expect, it } from "vitest";
import { noteWords } from "../src";

describe("noteWords", () => {
  it("calls a physio's visit a note", () => {
    expect(noteWords("physio")).toEqual({
      singular: "note",
      plural: "notes",
      Singular: "Note",
      Plural: "Notes",
    });
  });

  it("calls a care home's visit a care note", () => {
    expect(noteWords("care_home").singular).toBe("care note");
    expect(noteWords("care_home").Plural).toBe("Care notes");
  });

  it("calls a support worker's visit a shift note", () => {
    expect(noteWords("support_worker").singular).toBe("shift note");
    expect(noteWords("support_worker").Singular).toBe("Shift note");
  });
});
