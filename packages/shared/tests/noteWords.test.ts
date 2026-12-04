import { describe, expect, it } from "vitest";
import { noteWords } from "../src";

describe("noteWords", () => {
  it("calls every visit a note", () => {
    expect(noteWords()).toEqual({
      singular: "note",
      plural: "notes",
      Singular: "Note",
      Plural: "Notes",
    });
  });
});
