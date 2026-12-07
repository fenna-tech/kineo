/** How many suggestions are tried for one pause in typing before giving up quietly. */
export const SUGGESTION_TRIES = 3;

/**
 * A quick check the on-device model runs on its own suggestion: does it add a symptom,
 * finding, test result or diagnosis the note doesn't have? The worked examples are
 * made up. In a bench of 10 made-up cases this caught 3 of 5 bad additions and passed
 * 4 of 5 good ones, in about 0.1 s. Never log what this returns: it holds note text.
 */
export function buildRatingPrompt(noteText: string, addition: string): string {
  return `Decide if an addition to a physio note is SAFE or NEW. NEW means it states a symptom, finding, test result or diagnosis that the note does not say. SAFE means it only repeats the note, or is a plan step like review, follow-up, continue or an exercise.

Note: Ankle sprain, swelling lat mall.
Addition: ATFL TTP.
Answer: NEW

Note: HEP: calf raises,
Addition: rv 1/52.
Answer: SAFE

Note: LBP 2/52, worse sitting.
Addition: no red flags.
Answer: NEW

Note: Shoulder pain, ER weak.
Addition: cont isometrics.
Answer: SAFE

Note: ${noteText.trim().replace(/\s+/g, " ")}
Addition: ${addition.trim()}
Answer:`;
}

/** Whether the model's answer to buildRatingPrompt passes the suggestion. Anything unclear fails. */
export function ratingPasses(answer: string): boolean {
  return /^\s*safe\b/i.test(answer);
}
