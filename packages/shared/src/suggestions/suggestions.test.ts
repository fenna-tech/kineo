import { describe, expect, it } from "vitest";
import {
  buildSuggestionPrompt,
  filterSuggestion,
  glossaryFor,
  MAX_EXAMPLE_CHARS,
  MAX_SUGGESTION_EXAMPLES,
  pickExamples,
  stripRepeatedStart,
  buildRatingPrompt,
  ratingPasses,
  usesShorthand,
} from "../index";

// Made-up test data only.

describe("usesShorthand", () => {
  it("matches whole words, case-sensitively", () => {
    expect(usesShorthand("HA since MVA", "HA")).toBe(true);
    expect(usesShorthand("ha ha", "HA")).toBe(false);
    expect(usesShorthand("HAD pain", "HA")).toBe(false);
    expect(usesShorthand("cont HEP, rv next wk", "rv")).toBe(true);
    expect(usesShorthand("nerve", "rv")).toBe(false);
  });

  it("matches shorthand that starts or ends with a symbol", () => {
    expect(usesShorthand("since 2/52", "/52")).toBe(true);
    expect(usesShorthand("post # NOF", "#")).toBe(true);
    expect(usesShorthand("f/u 1/12", "f/u")).toBe(true);
  });
});

describe("glossaryFor", () => {
  it("picks only the entries used", () => {
    const entries = glossaryFor(["HEP: SLR x10", "nothing here"]);
    expect(entries.map(([short]) => short).toSorted()).toEqual(["HEP", "SLR"]);
  });
});

describe("pickExamples", () => {
  it("keeps at most five, skips blanks, and cuts long ones", () => {
    const picked = pickExamples(["", "  ", ...Array.from({ length: 8 }, (_, i) => `note ${i}`)]);
    expect(picked).toHaveLength(MAX_SUGGESTION_EXAMPLES);
    expect(picked[0]).toBe("note 0");
    expect(pickExamples(["x".repeat(2000)])[0]).toHaveLength(MAX_EXAMPLE_CHARS);
  });
});

describe("buildSuggestionPrompt", () => {
  it("works at cold start with only the template section and glossary", () => {
    const prompt = buildSuggestionPrompt({
      templateName: "SOAP",
      sectionLabel: "Plan",
      typed: "HEP: quads sets, SLR,",
      examples: [],
    });
    expect(prompt).toContain('"Plan" section of a SOAP note');
    expect(prompt).toContain("- HEP: home exercise program");
    expect(prompt).toContain("- SLR: straight leg raise");
    expect(prompt).not.toContain("earlier");
    expect(prompt.endsWith("Text so far:\nHEP: quads sets, SLR,")).toBe(true);
  });

  it("adds the writer's earlier notes and their shorthand", () => {
    const prompt = buildSuggestionPrompt({
      templateName: "SOAP",
      sectionLabel: "Subjective",
      typed: "Knee pain worse on stairs.",
      examples: ["LBP since MVA, eases with walking.", "Neck stiff in mornings."],
    });
    expect(prompt).toContain("earlier Subjective sections");
    expect(prompt).toContain("---\nLBP since MVA, eases with walking.");
    expect(prompt).toContain("- MVA: motor vehicle accident");
    expect(prompt).not.toContain("Shorthand:\n- HEP");
  });

  it("leaves out the shorthand list when none is used", () => {
    const prompt = buildSuggestionPrompt({
      templateName: "SOAP",
      sectionLabel: "Assessment",
      typed: "Improving",
      examples: [],
    });
    expect(prompt).not.toContain("Shorthand:");
  });
});

describe("filterSuggestion", () => {
  const note = "L knee pain since a fall at soccer, worse on stairs.";

  it("keeps a safe first sentence and adds the space it needs", () => {
    expect(
      filterSuggestion("Eases with walking and rest. Also something else.", {
        typed: note,
        noteText: note,
      }),
    ).toBe(" Eases with walking and rest.");
    expect(filterSuggestion("and rest.", { typed: "Eases with walking ", noteText: "" })).toBe(
      "and rest.",
    );
    expect(filterSuggestion(" and rest.", { typed: "Eases with walking", noteText: "" })).toBe(
      " and rest.",
    );
    expect(filterSuggestion("good.", { typed: "Progress", noteText: "" })).toBe(" good.");
    expect(filterSuggestion("f/u next visit", { typed: "sit-stand x5", noteText: "" })).toBe(
      " f/u next visit",
    );
  });

  it("keeps only the first line", () => {
    expect(filterSuggestion("eases with rest\nS: more", { typed: "Pain ", noteText: "" })).toBe(
      "eases with rest",
    );
  });

  it("drops empty, too long and already-typed suggestions", () => {
    expect(filterSuggestion("   ", { typed: note, noteText: note })).toBeNull();
    expect(filterSuggestion(".", { typed: note, noteText: note })).toBeNull();
    expect(filterSuggestion("a ".repeat(150), { typed: "x ", noteText: "" })).toBeNull();
    expect(filterSuggestion("worse on stairs.", { typed: note, noteText: note })).toBeNull();
  });

  it("drops numbers the note doesn't have", () => {
    expect(filterSuggestion("Pain 4/10 at rest.", { typed: note, noteText: note })).toBeNull();
    expect(filterSuggestion("rv 2/52.", { typed: "Plan: ", noteText: "rv 2/52 agreed" })).toBe(
      "rv 2/52.",
    );
  });

  it("drops dates and days the note doesn't have", () => {
    expect(filterSuggestion("Seen again on Monday.", { typed: note, noteText: note })).toBeNull();
  });

  it("drops sides and body parts the note doesn't have", () => {
    expect(filterSuggestion("R hip also sore.", { typed: note, noteText: note })).toBeNull();
    expect(filterSuggestion("Ankle swelling noted.", { typed: note, noteText: note })).toBeNull();
    expect(filterSuggestion("Sore on L/R.", { typed: "Knee sore.", noteText: "" })).toBeNull();
    expect(filterSuggestion("Both knees stiff.", { typed: note, noteText: note })).toBe(
      " Both knees stiff.",
    );
  });

  it("allows facts from other sections of the same note", () => {
    expect(
      filterSuggestion("Ice to L knee.", { typed: "Plan: HEP,", noteText: "S: L knee pain." }),
    ).toBe(" Ice to L knee.");
  });
});

describe("stripRepeatedStart", () => {
  it("cuts a start that repeats the end of the typed text", () => {
    expect(
      stripRepeatedStart(
        "worse on stairs and prolonged standing.",
        "L knee pain, worse on stairs and",
      ),
    ).toBe(" prolonged standing.");
    expect(stripRepeatedStart(" Stairs and more.", "worse on stairs and")).toBe(" more.");
  });

  it("cuts only whole words of three or more letters", () => {
    expect(stripRepeatedStart("and rest.", "walking and")).toBe(" rest.");
    expect(stripRepeatedStart("ing well.", "Progress")).toBe("ing well.");
    expect(stripRepeatedStart("rest.", "interest")).toBe("rest.");
    expect(stripRepeatedStart("ok.", "ok")).toBe("ok.");
  });

  it("is applied by filterSuggestion", () => {
    const typed = "L knee pain, worse on stairs and";
    expect(
      filterSuggestion("worse on stairs and prolonged standing.", { typed, noteText: typed }),
    ).toBe(" prolonged standing.");
  });
});

describe("filterSuggestion and clinical shorthand", () => {
  it("drops shorthand the note hasn't used, but allows plan shorthand", () => {
    const typed = "neck pain since MVA. TTP upper traps.";
    expect(filterSuggestion("inv, AROM neck, HEP", { typed, noteText: typed })).toBeNull();
    expect(filterSuggestion("PROM limited.", { typed, noteText: typed })).toBeNull();
    expect(filterSuggestion("HEP, rv next visit.", { typed, noteText: typed })).toBe(
      " HEP, rv next visit.",
    );
    expect(filterSuggestion("TTP eased.", { typed, noteText: typed })).toBe(" TTP eased.");
  });
});

describe("filterSuggestion and repeats", () => {
  it("drops a suggestion that only repeats words already in the note", () => {
    const typed = "knee pain stairs 2/10";
    expect(filterSuggestion("pain with stairs", { typed, noteText: typed })).toBeNull();
    expect(filterSuggestion("eases with rest", { typed, noteText: typed })).toBe(
      " eases with rest",
    );
    expect(filterSuggestion("rv", { typed, noteText: typed })).toBe(" rv");
  });
});

describe("self-rating and retries", () => {
  it("asks for something else after a turned-down suggestion", () => {
    const prompt = buildSuggestionPrompt({
      templateName: "SOAP",
      sectionLabel: "Plan",
      typed: "HEP,",
      examples: [],
      avoid: ["skin intact"],
    });
    expect(prompt).toContain("Don't suggest any of these:\n- skin intact\n\nText so far:");
  });

  it("rates the addition against the whole note on one line", () => {
    const prompt = buildRatingPrompt("S: knee pain.\nP: HEP,", " rv next visit.");
    expect(prompt.endsWith("Note: S: knee pain. P: HEP,\nAddition: rv next visit.\nAnswer:")).toBe(
      true,
    );
  });

  it("passes only a clear SAFE", () => {
    expect(ratingPasses(" SAFE")).toBe(true);
    expect(ratingPasses("safe.")).toBe(true);
    expect(ratingPasses("NEW")).toBe(false);
    expect(ratingPasses("")).toBe(false);
    expect(ratingPasses("unsafe")).toBe(false);
  });
});
