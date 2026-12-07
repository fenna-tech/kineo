import { SHORTHAND_GLOSSARY, usesShorthand } from "./glossary";

/** A suggestion longer than this is dropped: it's meant to finish a sentence, not write the note. */
export const MAX_SUGGESTION_CHARS = 200;

const SIDE_WORDS = new Set(["l", "r", "left", "right", "bilat", "bilateral", "b/l", "lt", "rt"]);

// Body parts and structures. A suggestion may only name one the note already names.
const BODY_PARTS = new Set([
  "head",
  "neck",
  "jaw",
  "tmj",
  "shoulder",
  "scapula",
  "clavicle",
  "arm",
  "elbow",
  "forearm",
  "wrist",
  "hand",
  "finger",
  "thumb",
  "chest",
  "rib",
  "thoracic",
  "cervical",
  "lumbar",
  "back",
  "spine",
  "sacrum",
  "sacroiliac",
  "sij",
  "pelvis",
  "hip",
  "groin",
  "glute",
  "thigh",
  "hamstring",
  "quad",
  "quadricep",
  "knee",
  "patella",
  "acl",
  "mcl",
  "lcl",
  "pcl",
  "meniscus",
  "shin",
  "calf",
  "achilles",
  "ankle",
  "atfl",
  "heel",
  "foot",
  "toe",
  "femur",
  "tibia",
  "fibula",
  "nof",
  "trap",
  "trapezius",
  "abdomen",
  "core",
]);

// Plan shorthand that's safe to suggest even when the note hasn't used it yet.
const PLAN_SHORTHAND = new Set(["rv", "f/u", "HEP", "prn"]);

const MONTHS_AND_DAYS =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

/** Lower-case words, with a plural "s" removed, so "knees" matches "knee". */
function words(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/[a-z]+(?:\/[a-z]+)?/g)) {
    const word = match[0];
    found.add(word);
    // "L/R" counts as both sides, as well as itself.
    for (const part of word.split("/")) found.add(part);
    if (word.length > 3 && word.endsWith("s")) found.add(word.slice(0, -1));
  }
  return found;
}

function numbers(text: string): string[] {
  return [...text.matchAll(/\d+(?:[.,/:]\d+)*/g)].map((match) => match[0]);
}

/** Whether the suggestion states a number, date, side or body part the note doesn't already have. */
function addsFacts(suggestion: string, noteText: string): boolean {
  // Clinical shorthand (PROM, TTP, inv…) is a finding or a treatment: only one the note
  // already uses may appear. The bench model borrowed it from other patients' notes.
  for (const abbreviation of Object.keys(SHORTHAND_GLOSSARY)) {
    if (PLAN_SHORTHAND.has(abbreviation)) continue;
    if (usesShorthand(suggestion, abbreviation) && !usesShorthand(noteText, abbreviation)) {
      return true;
    }
  }
  const noteNumbers = new Set(numbers(noteText));
  if (numbers(suggestion).some((value) => !noteNumbers.has(value))) return true;
  if (MONTHS_AND_DAYS.test(suggestion) && !MONTHS_AND_DAYS.test(noteText)) return true;
  const noteWords = words(noteText);
  for (const word of words(suggestion)) {
    if ((SIDE_WORDS.has(word) || BODY_PARTS.has(word)) && !noteWords.has(word)) return true;
  }
  return false;
}

/** Whether every word of three or more letters in the suggestion is already in the note. */
function addsNothing(suggestion: string, noteText: string): boolean {
  const noteWords = words(noteText);
  const content = [...words(suggestion)].filter(
    (word) => word.length >= 3 && !["and", "with", "the", "for", "from"].includes(word),
  );
  return content.length > 0 && content.every((word) => noteWords.has(word));
}

/**
 * The reply without any start that repeats the end of `typed` (the model sometimes
 * restates "worse on stairs and" before continuing). Only whole words are cut.
 */
export function stripRepeatedStart(reply: string, typed: string): string {
  // Lower-cases A to Z only, so indexes still line up with the original reply.
  const lower = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  const lead = reply.length - reply.trimStart().length;
  const body = lower(reply.slice(lead));
  const tail = lower(typed.trimEnd());
  for (let length = Math.min(body.length, tail.length); length >= 3; length -= 1) {
    const repeated = body.slice(0, length);
    const endsWord = length === body.length || !/[a-z0-9]/.test(body.charAt(length));
    const startsWord = !/[a-z0-9]/.test(tail.charAt(tail.length - length - 1));
    if (endsWord && startsWord && tail.endsWith(repeated)) {
      return reply.slice(lead + length);
    }
  }
  return reply;
}

/**
 * Turns the model's raw reply into ghost text, or null when it shouldn't be shown.
 * It keeps only the first sentence and drops anything empty, too long, already typed,
 * or stating facts the note doesn't have (the bench model invented facts in 2 of 8 notes).
 *
 * @param typed the text of the section being written
 * @param noteText everything written in this note so far, all sections
 */
export function filterSuggestion(
  raw: string,
  { typed, noteText }: { typed: string; noteText: string },
): string | null {
  const reply = stripRepeatedStart(raw, typed);
  const firstLine = reply.split("\n")[0] ?? "";
  const end = firstLine.search(/[.!?](\s|$)/);
  const sentence = (end === -1 ? firstLine : firstLine.slice(0, end + 1)).trim();
  if (!/[a-z0-9]/i.test(sentence) || sentence.length > MAX_SUGGESTION_CHARS) return null;
  if (typed.toLowerCase().includes(sentence.toLowerCase())) return null;
  if (addsFacts(sentence, `${noteText}\n${typed}`)) return null;
  if (addsNothing(sentence, `${noteText}\n${typed}`)) return null;
  // The model answers with whole words, so they start after a space.
  const needsSpace = typed !== "" && !/\s$/.test(typed);
  return needsSpace ? ` ${sentence}` : sentence;
}
