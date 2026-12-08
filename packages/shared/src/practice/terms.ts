import {
  MAX_CUSTOM_PERSON_WORD_LENGTH,
  customPersonTermSchema,
  resolvedPersonTerm,
  tidyPersonWord,
  type CustomPersonTerm,
  type PersonTerm,
  type ProfileSettingsInput,
} from "./profiles";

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

/** A word as it reads mid-sentence: "Members" is "members", but "PSW clients" keeps its capitals. */
function lowerFirst(word: string): string {
  const [first = "", second = ""] = word;
  if (second !== second.toLowerCase()) return word;
  return first.toLowerCase() + word.slice(first.length);
}

function upperFirst(word: string): string {
  const [first = ""] = word;
  return first.toUpperCase() + word.slice(first.length);
}

/** The words for a practice's own term, in the same cases as the built-in ones. */
function customWords(custom: CustomPersonTerm): PersonWords {
  const singular = tidyPersonWord(custom.singular);
  const plural = tidyPersonWord(custom.plural);
  return {
    singular: lowerFirst(singular),
    plural: lowerFirst(plural),
    Singular: upperFirst(singular),
    Plural: upperFirst(plural),
  };
}

/** A built-in term, or the practice's own words for one and several. */
export type PersonNaming = PersonTerm | CustomPersonTerm;

/** The words for the people a practice sees, lower and sentence case. */
export function personWords(naming: PersonNaming): PersonWords {
  return typeof naming === "string" ? WORDS[naming] : customWords(naming);
}

/** What the practice calls the people it sees: its own words if it typed them, else its choice. */
export function practiceNaming(settings: ProfileSettingsInput): PersonNaming {
  return settings.customPersonTerm ?? resolvedPersonTerm(settings);
}

/** The words for the people a practice sees, from its settings. */
export function practiceWords(settings: ProfileSettingsInput): PersonWords {
  return personWords(practiceNaming(settings));
}

/** What a practice types for its own term, before checking. */
export interface CustomPersonTermInput {
  readonly singular: string;
  readonly plural: string;
}

/**
 * The plural to suggest while the practice hasn't typed one: "member" gives "members",
 * "family" gives "families". The practice can always change it.
 */
export function suggestedPlural(singular: string): string {
  const word = tidyPersonWord(singular);
  if (word === "") return "";
  const suffix = /[^aeiou]y$/i.test(word) ? "ies" : /(s|x|z|ch|sh)$/i.test(word) ? "es" : "s";
  const stem = suffix === "ies" ? word.slice(0, -1) : word;
  const shouting = word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase();
  return stem + (shouting ? suffix.toUpperCase() : suffix);
}

/** What's wrong with one of the two words, or null. */
function wordProblem(value: string, which: "one" | "more"): string | null {
  const word = tidyPersonWord(value);
  const subject = which === "one" ? "the word for one person" : "the word for more than one";
  if (word === "") return `Type ${subject}.`;
  if (word.length > MAX_CUSTOM_PERSON_WORD_LENGTH) {
    return `Keep ${subject} to ${MAX_CUSTOM_PERSON_WORD_LENGTH} characters or fewer.`;
  }
  if (!customPersonTermSchema.shape.singular.safeParse(word).success) {
    return `Use only letters, spaces, hyphens, apostrophes and full stops in ${subject}.`;
  }
  return null;
}

export type CustomPersonTermCheck =
  | { readonly ok: true; readonly value: CustomPersonTerm }
  | { readonly ok: false; readonly singular: string | null; readonly plural: string | null };

/** Checks the practice's own words and gives them back tidied, or a message for each field. */
export function checkCustomPersonTerm(input: CustomPersonTermInput): CustomPersonTermCheck {
  const singular = wordProblem(input.singular, "one");
  const plural = wordProblem(input.plural, "more");
  if (singular !== null || plural !== null) return { ok: false, singular, plural };
  return {
    ok: true,
    value: { singular: tidyPersonWord(input.singular), plural: tidyPersonWord(input.plural) },
  };
}

/**
 * Fills {singular}, {plural}, {Singular} and {Plural} in UI copy, e.g.
 * personCopy("resident", "New {Singular}") is "New Resident"; write copy such as
 * "New {singular}" so sentence case holds.
 */
export function personCopy(naming: PersonNaming, template: string): string {
  const words = personWords(naming);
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

/**
 * The practice's own words after typing in one of the two boxes. While the plural is
 * empty or still the suggested one, it follows the word for one person.
 */
export function typedCustomPersonTerm(
  current: CustomPersonTermInput,
  change: { readonly singular?: string; readonly plural?: string },
): CustomPersonTermInput {
  if (change.plural !== undefined) return { ...current, plural: change.plural };
  if (change.singular === undefined) return current;
  const following = current.plural === "" || current.plural === suggestedPlural(current.singular);
  return {
    singular: change.singular,
    plural: following ? suggestedPlural(change.singular) : current.plural,
  };
}

const PEOPLE: PersonWords = {
  singular: "person",
  plural: "people",
  Singular: "Person",
  Plural: "People",
};

/**
 * The words for a choice still being made: the practice's own words once they're
 * usable, "person" and "people" while Other is picked but not filled in yet.
 */
export function choiceWords(term: PersonTerm, custom: CustomPersonTermInput | null): PersonWords {
  if (custom === null) return personWords(term);
  const checked = checkCustomPersonTerm(custom);
  return checked.ok ? personWords(checked.value) : PEOPLE;
}
