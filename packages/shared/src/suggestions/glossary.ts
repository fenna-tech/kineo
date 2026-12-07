/**
 * Common physio shorthand, given to the suggestion model so it reads notes correctly.
 * Without it Gemma misread shorthand such as "# NOF" or "rv 2/52" in the bench.
 */
export const SHORTHAND_GLOSSARY: Readonly<Record<string, string>> = {
  "/52": "weeks (e.g. 3/52 = 3 weeks)",
  "/12": "months (e.g. 6/12 = 6 months) or session count",
  HBB: "hand behind back",
  RC: "rotator cuff",
  "ER/IR": "external/internal rotation",
  HEP: "home exercise program",
  rv: "review",
  LBP: "low back pain",
  "P&N": "pins and needles",
  SLR: "straight leg raise",
  "f/u": "follow-up",
  q2h: "every 2 hours",
  "#": "fracture",
  NOF: "neck of femur",
  "4WW": "four-wheeled walker",
  TUG: "Timed Up and Go",
  TKR: "total knee replacement",
  POD: "post-operative day",
  prn: "as needed",
  inv: "inversion",
  "lat mall": "lateral malleolus",
  WB: "weight bearing",
  ATFL: "anterior talofibular ligament",
  TTP: "tender to palpation",
  RTP: "return to play",
  PAINAD: "Pain Assessment in Advanced Dementia scale (0-10)",
  PROM: "passive range of motion",
  AROM: "active range of motion",
  BLE: "both lower extremities",
  RN: "registered nurse",
  HA: "headache",
  MVA: "motor vehicle accident",
  NAD: "no abnormality detected",
  WAD: "whiplash-associated disorder",
  DNF: "deep neck flexor",
  BW: "body weight",
  SOB: "shortness of breath",
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whether `abbreviation` appears in `text` as its own word (case-sensitive, so "HA" isn't "ha"). */
export function usesShorthand(text: string, abbreviation: string): boolean {
  const start = /^\w/.test(abbreviation) ? "(?<![\\w/])" : "";
  const end = /\w$/.test(abbreviation) ? "(?![\\w])" : "";
  return new RegExp(`${start}${escapeRegExp(abbreviation)}${end}`).test(text);
}

/** The glossary entries whose shorthand appears in any of `texts`. */
export function glossaryFor(
  texts: readonly string[],
  glossary: Readonly<Record<string, string>> = SHORTHAND_GLOSSARY,
): [string, string][] {
  return Object.entries(glossary).filter(([abbreviation]) =>
    texts.some((text) => usesShorthand(text, abbreviation)),
  );
}
