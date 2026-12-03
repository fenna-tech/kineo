import type { PersonTerm, PracticeType } from "./profiles";

export interface PersonWords {
  readonly singular: string;
  readonly plural: string;
  readonly Singular: string;
  readonly Plural: string;
}

const WORDS: Readonly<Record<PersonTerm, PersonWords>> = {
  patient: { singular: "patient", plural: "patients", Singular: "Patient", Plural: "Patients" },
  resident: {
    singular: "resident",
    plural: "residents",
    Singular: "Resident",
    Plural: "Residents",
  },
  client: { singular: "client", plural: "clients", Singular: "Client", Plural: "Clients" },
};

/** The words for the people a practice sees, lower and sentence case. */
export function personWords(term: PersonTerm): PersonWords {
  return WORDS[term];
}

/**
 * Fills {singular}, {plural}, {Singular} and {Plural} in UI copy, e.g.
 * personCopy("resident", "New {Singular}") is "New Resident"; write copy such as
 * "New {singular}" so sentence case holds.
 */
export function personCopy(term: PersonTerm, template: string): string {
  const words = WORDS[term];
  return template.replace(
    /\{(singular|plural|Singular|Plural)\}/g,
    (_match, key: keyof PersonWords) => words[key],
  );
}

export interface NoteWords {
  readonly singular: string;
  readonly plural: string;
  readonly Singular: string;
  readonly Plural: string;
}

const NOTE_WORDS: Readonly<Record<PracticeType, NoteWords>> = {
  physio: { singular: "note", plural: "notes", Singular: "Note", Plural: "Notes" },
  care_home: {
    singular: "care note",
    plural: "care notes",
    Singular: "Care note",
    Plural: "Care notes",
  },
  support_worker: {
    singular: "shift note",
    plural: "shift notes",
    Singular: "Shift note",
    Plural: "Shift notes",
  },
};

/** What a practice calls a visit note: note, care note or shift note. */
export function noteWords(practiceType: PracticeType): NoteWords {
  return NOTE_WORDS[practiceType];
}
