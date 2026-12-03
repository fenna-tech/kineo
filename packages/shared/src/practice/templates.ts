import { z } from "zod";
import type { PracticeType } from "./profiles";

/**
 * Note templates: a named list of sections a visit note is written in. Shapes mirror
 * the server's note_templates table and visits.sections column (camelCase here).
 */

export const MAX_TEMPLATE_SECTIONS = 12;
export const MAX_TEMPLATE_OPTIONS = 8;
export const MAX_SECTION_TEXT_LENGTH = 10000;
export const MAX_SECTION_OPTION_LENGTH = 40;

export const noteSectionKindSchema = z.enum(["text", "choice", "multi"]);
export type NoteSectionKind = z.infer<typeof noteSectionKindSchema>;

const optionSchema = z
  .string()
  .trim()
  .min(1, "Options can't be blank.")
  .max(MAX_SECTION_OPTION_LENGTH, "Keep each option to 40 characters or fewer.");

export const noteTemplateSectionSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z0-9_-]{1,40}$/, "Section ids use lowercase letters, numbers, - and _."),
    label: z
      .string()
      .trim()
      .min(1, "Give the section a label.")
      .max(80, "Keep labels to 80 characters or fewer."),
    hint: z.string().trim().max(200, "Keep hints to 200 characters or fewer.").optional(),
    kind: noteSectionKindSchema,
    options: z.array(optionSchema).optional(),
  })
  .strict()
  .superRefine((section, ctx) => {
    if (section.kind === "text") {
      if (section.options !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "Only choice sections have options.",
        });
      }
      return;
    }
    const options = section.options ?? [];
    if (options.length < 2 || options.length > MAX_TEMPLATE_OPTIONS) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "Add between 2 and 8 options.",
      });
    }
    // Same rule as the server: options differ ignoring case and outer spaces.
    if (new Set(options.map((option) => option.trim().toLowerCase())).size !== options.length) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Options must be different." });
    }
  });

export const noteTemplateSectionsSchema = z
  .array(noteTemplateSectionSchema)
  .max(MAX_TEMPLATE_SECTIONS, "Use 12 sections or fewer.")
  .superRefine((sections, ctx) => {
    const ids = new Set<string>();
    sections.forEach((section, index) => {
      if (ids.has(section.id)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "Each section needs its own id.",
        });
      }
      ids.add(section.id);
    });
  });

export const noteTemplateSchema = z.object({
  id: z.uuid(),
  ownerId: z.string().trim().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Give the template a name.")
    .max(80, "Keep names to 80 characters or fewer."),
  description: z.string().trim().max(200, "Keep descriptions to 200 characters or fewer."),
  sections: noteTemplateSectionsSchema,
  isDefault: z.boolean(),
  position: z.int().nonnegative(),
  archivedAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});

const sectionValueSchema = z.union([
  z.string().max(MAX_SECTION_TEXT_LENGTH, "That section is too long."),
  z
    .array(z.string().max(MAX_SECTION_OPTION_LENGTH, "That choice is too long."))
    .max(MAX_TEMPLATE_OPTIONS, "Too many choices picked."),
]);

/** What was written in a visit's sections, keyed by section id; null for a plain note. */
export const visitSectionsSchema = z
  .record(z.string().regex(/^[a-z0-9_-]{1,40}$/, "Unknown note section."), sectionValueSchema)
  .refine((sections) => Object.keys(sections).length <= MAX_TEMPLATE_SECTIONS, {
    message: "Use 12 sections or fewer.",
  })
  .nullable();

export type NoteTemplateSection = z.infer<typeof noteTemplateSectionSchema>;
export type NoteTemplate = z.infer<typeof noteTemplateSchema>;
export type VisitSections = z.infer<typeof visitSectionsSchema>;

/** A built-in template as it is offered before it is saved as a row. */
export interface BuiltInTemplate {
  readonly name: string;
  readonly description: string;
  readonly sections: readonly NoteTemplateSection[];
  readonly isDefault: boolean;
  readonly position: number;
}

const text = (id: string, label: string, hint?: string): NoteTemplateSection =>
  hint === undefined ? { id, label, kind: "text" } : { id, label, hint, kind: "text" };

export const BUILT_IN_TEMPLATES: Readonly<Record<PracticeType, readonly BuiltInTemplate[]>> = {
  physio: [
    {
      name: "SOAP note",
      description: "Subjective, objective, assessment and plan.",
      isDefault: true,
      position: 0,
      sections: [
        text("subjective", "Subjective"),
        text("objective", "Objective"),
        text("assessment", "Assessment"),
        text("plan", "Plan"),
      ],
    },
    {
      name: "Treatment note",
      description: "What you did and how it went.",
      isDefault: false,
      position: 1,
      sections: [
        text("treatment", "Treatment"),
        text("response", "Response to treatment"),
        text("next-steps", "Next steps"),
      ],
    },
  ],
  care_home: [
    {
      name: "Daily care note",
      description: "How the day went for a resident.",
      isDefault: true,
      position: 0,
      sections: [
        {
          id: "mood",
          label: "Mood",
          kind: "choice",
          options: ["Settled", "Anxious", "Low", "Unsettled"],
        },
        { id: "meals", label: "Meals", kind: "choice", options: ["All", "Most", "Some", "None"] },
        text("mobility", "Mobility"),
        {
          id: "care-tasks",
          label: "Care tasks",
          kind: "multi",
          options: ["Bathing", "Dressing", "Medication", "Toileting", "Repositioning"],
        },
        text("notes", "Notes"),
      ],
    },
    {
      name: "Incident report",
      description: "What happened and what was done.",
      isDefault: false,
      position: 1,
      sections: [
        text("what-happened", "What happened"),
        text("action-taken", "Action taken"),
        text("follow-up", "Follow-up"),
      ],
    },
  ],
  support_worker: [
    {
      name: "Shift note",
      description: "What you did on a shift.",
      isDefault: true,
      position: 0,
      sections: [
        text("activities", "Activities"),
        {
          id: "mood",
          label: "Mood",
          kind: "choice",
          options: ["Happy", "Calm", "Tired", "Upset"],
        },
        text("notes", "Notes"),
        text("mileage", "Mileage", "Add kilometres as a line item"),
      ],
    },
  ],
};

/**
 * A plain-text version of a sectioned note, "Label: value" per line, so the visit's
 * note text stays filled for search and for older app versions. Empty sections are
 * skipped; lists are joined with ", ".
 */
export function sectionsToNoteText(
  sections: VisitSections | undefined,
  template: { readonly sections: readonly Pick<NoteTemplateSection, "id" | "label">[] },
): string {
  if (!sections) return "";
  const lines: string[] = [];
  for (const section of template.sections) {
    const value = sections[section.id];
    if (value === undefined) continue;
    const written = Array.isArray(value)
      ? value
          .map((item) => item.trim())
          .filter((item) => item !== "")
          .join(", ")
      : value.trim();
    if (written !== "") lines.push(`${section.label}: ${written}`);
  }
  return lines.join("\n");
}
