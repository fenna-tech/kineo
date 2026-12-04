import {
  resolvedPersonTerm,
  type PracticeType,
  type ProfileSettingsInput,
} from "../practice/profiles";
import type { NoteTemplate } from "../practice/templates";
import { personWords } from "../practice/terms";

/** The short name of each kind of practice, for a Settings row ("Physio clinic"). */
export const PRACTICE_TYPE_SHORT_LABELS: Readonly<Record<PracticeType, string>> = {
  physio: "Physio clinic",
  care_home: "Care home",
  support_worker: "Support worker",
};

/** The line under Practice profile in Settings: "Physio clinic · patients". */
export function practiceProfileSummary(
  settings: Pick<ProfileSettingsInput, "practiceType" | "personTerm">,
): string {
  const words = personWords(resolvedPersonTerm(settings));
  return `${PRACTICE_TYPE_SHORT_LABELS[settings.practiceType]} · ${words.plural}`;
}

/**
 * The line under Note templates in Settings: the default template ("SOAP note · default"),
 * or how many there are when none is the default. Archived templates don't count.
 */
export function noteTemplatesSummary(templates: readonly NoteTemplate[]): string {
  const active = templates.filter((template) => template.archivedAt === null);
  if (active.length === 0) return "No templates";
  const fallback = active.find((template) => template.isDefault);
  if (fallback) return `${fallback.name} · default`;
  return active.length === 1 ? "1 template" : `${active.length} templates`;
}

/** "4 sections", "1 section". */
export function sectionCountLabel(count: number): string {
  return count === 1 ? "1 section" : `${count} sections`;
}
