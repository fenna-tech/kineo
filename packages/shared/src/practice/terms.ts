import type { PersonTerm } from "./profiles";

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

const NOTE_WORDS: NoteWords = {
  singular: "note",
  plural: "notes",
  Singular: "Note",
  Plural: "Notes",
};

/** What a visit note is called. */
export function noteWords(): NoteWords {
  return NOTE_WORDS;
}
