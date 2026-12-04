import {
  resolvedFieldGroups,
  resolvedPersonTerm,
  type ProfileSettingsInput,
} from "../practice/profiles";
import type { NoteTemplate } from "../practice/templates";
import { personWords } from "../practice/terms";

/** The line under Practice profile in Settings: "Patients · 6 fields". */
export function practiceProfileSummary(settings: ProfileSettingsInput): string {
  const count =
    resolvedFieldGroups(settings).filter((group) => group !== "custom").length +
    (settings.customFields?.length ?? 0);
  const fields = count === 1 ? "1 field" : `${count} fields`;
  return `${personWords(resolvedPersonTerm(settings)).Plural} · ${fields}`;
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
