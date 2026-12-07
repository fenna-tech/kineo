import { glossaryFor, SHORTHAND_GLOSSARY } from "./glossary";

/** At most this many of the writer's earlier notes go into a prompt. */
export const MAX_SUGGESTION_EXAMPLES = 5;
/** Each earlier note is cut to this many characters, so all of them stay under ~750 tokens. */
export const MAX_EXAMPLE_CHARS = 600;

export interface SuggestionPromptInput {
  /** The note template's name, such as "SOAP". */
  templateName: string;
  /** The section being written, such as "Subjective". */
  sectionLabel: string;
  /** What's in this section so far. */
  typed: string;
  /**
   * The writer's own earlier text for this template section, newest first. Read from
   * this device only. Empty for a new user: the prompt then uses only the template
   * section and the glossary.
   */
  examples: readonly string[];
  glossary?: Readonly<Record<string, string>>;
  /** Suggestions already turned down for this text, so a retry says something else. */
  avoid?: readonly string[];
}

/** The writer's earlier notes that fit: non-empty, newest first, each within the limit. */
export function pickExamples(examples: readonly string[]): string[] {
  const picked: string[] = [];
  for (const example of examples) {
    if (picked.length === MAX_SUGGESTION_EXAMPLES) break;
    const text = example.trim().slice(0, MAX_EXAMPLE_CHARS);
    if (text === "") continue;
    picked.push(text);
  }
  return picked;
}

/**
 * The instruction sent to the on-device model to finish the sentence being typed.
 * Never log what this returns: it holds note text.
 */
export function buildSuggestionPrompt({
  templateName,
  sectionLabel,
  typed,
  examples,
  glossary = SHORTHAND_GLOSSARY,
  avoid = [],
}: SuggestionPromptInput): string {
  const picked = pickExamples(examples);
  const shorthand = glossaryFor([typed, ...picked], glossary);
  const parts = [
    `You help a physiotherapist finish the sentence they are typing in the "${sectionLabel}" section of a ${templateName} note.`,
    [
      "Rules:",
      "- Continue from exactly where the text stops. Reply with only the words to add, at most one sentence.",
      "- Use only facts already in the text. Never add numbers, dates, sides, body parts, findings, diagnoses or treatments that are not written.",
      "- Match the writer's style and shorthand. Use Canadian spelling.",
      "- If nothing safe fits, reply with nothing.",
    ].join("\n"),
  ];
  if (shorthand.length > 0) {
    parts.push(
      ["Shorthand:", ...shorthand.map(([short, meaning]) => `- ${short}: ${meaning}`)].join("\n"),
    );
  }
  if (picked.length > 0) {
    parts.push(
      [
        `The writer's earlier ${sectionLabel} sections, for style only (they are about other visits):`,
        ...picked.map((example) => `---\n${example}`),
        "---",
      ].join("\n"),
    );
  }
  if (avoid.length > 0) {
    parts.push(["Don't suggest any of these:", ...avoid.map((text) => `- ${text}`)].join("\n"));
  }
  parts.push(`Text so far:\n${typed}`);
  return parts.join("\n\n");
}
