import { ArrowDown, ArrowUp, Xmark } from "@gravity-ui/icons";
import { AlertDialog, Button, FieldError, Input, Label, Switch, TextField } from "@heroui/react";
import {
  MAX_TEMPLATE_SECTIONS,
  type NoteSectionKind,
  type NoteTemplate,
  type NoteTemplateSection,
} from "@kineo/shared";
import { useState, type FormEvent } from "react";
import { PendingButton } from "../components/PendingButton";
import { SETTINGS_CARD, SettingsScreen } from "../components/SettingsScreen";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

/** A section as it's edited: options are typed as one comma-separated line. */
interface SectionDraft {
  id: string;
  label: string;
  hint: string;
  kind: NoteSectionKind;
  options: string;
}

interface TemplateDraft {
  /** Missing for a template that hasn't been saved yet. */
  id?: string;
  name: string;
  description: string;
  sections: SectionDraft[];
  isDefault: boolean;
}

const NEW = "new";

function draftOf(template: NoteTemplate): TemplateDraft {
  return {
    id: template.id,
    name: template.name,
    description: template.description,
    isDefault: template.isDefault,
    sections: template.sections.map((section) => ({
      id: section.id,
      label: section.label,
      hint: section.hint ?? "",
      kind: section.kind,
      options: (section.options ?? []).join(", "),
    })),
  };
}

function blankDraft(): TemplateDraft {
  return {
    name: "",
    description: "",
    isDefault: false,
    sections: [{ id: "notes", label: "Notes", hint: "", kind: "text", options: "" }],
  };
}

/** The sections as the template stores them. Ids never change, so notes keep their sections. */
function sectionsOf(draft: TemplateDraft): NoteTemplateSection[] {
  return draft.sections.map(({ id, label, hint, kind, options }) => {
    const base = { id, label: label.trim(), kind };
    const withHint = hint.trim() === "" ? base : { ...base, hint: hint.trim() };
    if (kind === "text") return withHint;
    return {
      ...withHint,
      options: options
        .split(",")
        .map((option) => option.trim())
        .filter((option) => option !== ""),
    };
  });
}

/**
 * A new section's id. It's never one used before, even by a removed section, so notes
 * written in an old section never show under a new one.
 */
function newSectionId(sections: readonly SectionDraft[]): string {
  const used = new Set(sections.map((section) => section.id));
  let id = `section-${crypto.randomUUID().slice(0, 8)}`;
  while (used.has(id)) id = `section-${crypto.randomUUID().slice(0, 8)}`;
  return id;
}

function sameDraft(a: TemplateDraft, b: TemplateDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sectionCount(count: number): string {
  return count === 1 ? "1 section" : `${count} sections`;
}

/** Runs a change, turning a refused one into an error toast. Resolves to whether it worked. */
async function attempt<T>(change: () => Promise<T>): Promise<T | null> {
  try {
    return await change();
  } catch (caught) {
    const message = userMessage(caught);
    if (message === null) throw caught;
    notifyError(message);
    return null;
  }
}

/**
 * Settings › Note templates: the templates notes start from, in the order the note
 * editor offers them. Pick one to change its name and sections, make it the default
 * or archive it (archived templates stay on notes already written from them).
 */
export function NoteTemplates() {
  const store = useStore();
  const { noteTemplates } = usePracticeData();
  const active = noteTemplates.filter((template) => template.archivedAt === null);
  const archived = noteTemplates.filter((template) => template.archivedAt !== null);

  const [selectedId, setSelectedId] = useState<string | null>(() => active[0]?.id ?? null);
  const selected =
    selectedId === NEW ? null : (noteTemplates.find((t) => t.id === selectedId) ?? null);
  const [baseline, setBaseline] = useState<TemplateDraft | null>(() =>
    selected ? draftOf(selected) : null,
  );
  const [draft, setDraft] = useState<TemplateDraft | null>(baseline);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const isDirty = draft !== null && baseline !== null && !sameDraft(draft, baseline);

  function open(id: string) {
    const template = id === NEW ? null : noteTemplates.find((t) => t.id === id);
    const next = template ? draftOf(template) : blankDraft();
    setSelectedId(id);
    setBaseline(next);
    setDraft(next);
    setNameError(null);
  }

  function choose(id: string) {
    if (id === selectedId) return;
    if (isDirty) setSwitchingTo(id);
    else open(id);
  }

  function updateSection(index: number, change: Partial<SectionDraft>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            sections: current.sections.map((section, i) =>
              i === index ? { ...section, ...change } : section,
            ),
          }
        : current,
    );
  }

  function moveSection(index: number, by: -1 | 1) {
    setDraft((current) => {
      if (!current) return current;
      const sections = [...current.sections];
      const [moving] = sections.splice(index, 1);
      if (!moving) return current;
      sections.splice(index + by, 0, moving);
      return { ...current, sections };
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || saving) return;
    if (draft.name.trim() === "") {
      setNameError("Give the template a name.");
      return;
    }
    if (draft.sections.length === 0) {
      notifyError("Add at least one section.");
      return;
    }
    setSaving(true);
    try {
      const saved = await attempt(() =>
        store.saveNoteTemplate({
          ...(draft.id === undefined ? {} : { id: draft.id }),
          name: draft.name.trim(),
          description: draft.description.trim(),
          sections: sectionsOf(draft),
          isDefault: draft.isDefault,
        }),
      );
      if (saved) {
        const next = draftOf(saved);
        setSelectedId(saved.id);
        setBaseline(next);
        setDraft(next);
        notify(draft.id === undefined ? "Template added" : "Template saved");
      }
    } finally {
      setSaving(false);
    }
  }

  async function archive(template: NoteTemplate) {
    setBusy(true);
    try {
      const done = await attempt(() => store.archiveNoteTemplate(template.id));
      if (done) {
        const next = active.find((t) => t.id !== template.id);
        if (next) open(next.id);
        else {
          setSelectedId(null);
          setBaseline(null);
          setDraft(null);
        }
        notify("Template archived", () => {
          void attempt(() => store.restoreNoteTemplate(template.id));
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore(template: NoteTemplate) {
    setBusy(true);
    try {
      if (await attempt(() => store.restoreNoteTemplate(template.id))) {
        notify("Template restored");
      }
    } finally {
      setBusy(false);
    }
  }

  /** Moves the template one place among the live ones (archived ones keep their places). */
  async function moveTemplate(template: NoteTemplate, by: -1 | 1) {
    const neighbour = active[active.findIndex((t) => t.id === template.id) + by];
    if (!neighbour) return;
    const position = noteTemplates.findIndex((t) => t.id === neighbour.id);
    setBusy(true);
    try {
      await attempt(() => store.moveNoteTemplate(template.id, position));
    } finally {
      setBusy(false);
    }
  }

  const activeIndex = selected ? active.findIndex((t) => t.id === selected.id) : -1;
  const isArchived = selected?.archivedAt != null;

  return (
    <SettingsScreen
      wide
      title="Note templates"
      subtitle="Starting points for notes. Templates come from your practice profile and you can change them."
      isDirty={isDirty}
      action={
        draft ? (
          <PendingButton
            type="submit"
            form="note-template-form"
            variant="primary"
            className="h-11 px-4"
            pending={saving}
            pendingLabel="Saving…"
          >
            Save template
          </PendingButton>
        ) : null
      }
    >
      <div className="grid max-w-[1000px] items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <TemplateList
            label="Templates"
            templates={active}
            selectedId={selectedId}
            onChoose={choose}
          />
          <Button variant="secondary" className="h-11 self-start" onPress={() => choose(NEW)}>
            Add template
          </Button>
          {archived.length > 0 ? (
            <TemplateList
              label="Archived"
              templates={archived}
              selectedId={selectedId}
              onChoose={choose}
            />
          ) : null}
        </div>

        {draft ? (
          <form
            id="note-template-form"
            aria-label={draft.id === undefined ? "New template" : `Edit ${baseline?.name ?? ""}`}
            className={SETTINGS_CARD}
            onSubmit={(event) => void save(event)}
            noValidate
          >
            {isArchived ? (
              <p className="rounded-md bg-(--subtle) px-3 py-2 text-sm text-muted">
                This template is archived, so new notes can&apos;t use it. Notes already written
                from it keep it.
              </p>
            ) : null}
            <TextField
              value={draft.name}
              onChange={(name) => {
                setDraft({ ...draft, name });
                setNameError(null);
              }}
              isInvalid={nameError !== null}
            >
              <Label>Template name</Label>
              <Input className="h-11" autoComplete="off" />
              <FieldError>{nameError}</FieldError>
            </TextField>
            <TextField
              value={draft.description}
              onChange={(description) => setDraft({ ...draft, description })}
            >
              <Label>Description (optional)</Label>
              <Input className="h-11" autoComplete="off" placeholder="What it's for" />
            </TextField>

            <div className="flex items-center justify-between gap-4 pt-1">
              <h2 id="sections-heading" className="text-sm font-medium">
                Sections
              </h2>
              <Button
                variant="ghost"
                className="h-11"
                isDisabled={draft.sections.length >= MAX_TEMPLATE_SECTIONS}
                onPress={() =>
                  setDraft({
                    ...draft,
                    sections: [
                      ...draft.sections,
                      {
                        id: newSectionId(draft.sections),
                        label: "",
                        hint: "",
                        kind: "text",
                        options: "",
                      },
                    ],
                  })
                }
              >
                Add section
              </Button>
            </div>
            {draft.sections.length === 0 ? (
              <p className="text-sm text-muted">No sections yet. Add one to write notes in.</p>
            ) : (
              <ol aria-labelledby="sections-heading" className="flex flex-col gap-2">
                {draft.sections.map((section, index) => (
                  <li
                    key={section.id}
                    aria-label={section.label.trim() || `Section ${index + 1}`}
                    className="flex items-start gap-2 rounded-md bg-(--subtle) p-3"
                  >
                    <div className="flex flex-col">
                      <Button
                        isIconOnly
                        variant="ghost"
                        className="size-11 min-w-11"
                        aria-label={`Move ${section.label.trim() || "section"} up`}
                        isDisabled={index === 0}
                        onPress={() => moveSection(index, -1)}
                      >
                        <ArrowUp width={14} height={14} aria-hidden />
                      </Button>
                      <Button
                        isIconOnly
                        variant="ghost"
                        className="size-11 min-w-11"
                        aria-label={`Move ${section.label.trim() || "section"} down`}
                        isDisabled={index === draft.sections.length - 1}
                        onPress={() => moveSection(index, 1)}
                      >
                        <ArrowDown width={14} height={14} aria-hidden />
                      </Button>
                    </div>
                    <div className="grid flex-1 gap-2 sm:grid-cols-2">
                      <TextField
                        value={section.label}
                        onChange={(label) => updateSection(index, { label })}
                      >
                        <Label className="text-xs">Label</Label>
                        <Input className="h-10" autoComplete="off" />
                      </TextField>
                      <TextField
                        value={section.hint}
                        onChange={(hint) => updateSection(index, { hint })}
                      >
                        <Label className="text-xs">Hint (optional)</Label>
                        <Input className="h-10" autoComplete="off" />
                      </TextField>
                      {section.kind === "text" ? null : (
                        <TextField
                          className="sm:col-span-2"
                          value={section.options}
                          onChange={(options) => updateSection(index, { options })}
                        >
                          <Label className="text-xs">
                            {section.kind === "multi"
                              ? "Choices, pick any (separate with commas)"
                              : "Choices, pick one (separate with commas)"}
                          </Label>
                          <Input className="h-10" autoComplete="off" />
                        </TextField>
                      )}
                    </div>
                    <Button
                      isIconOnly
                      variant="ghost"
                      className="size-11 min-w-11"
                      aria-label={`Remove ${section.label.trim() || "section"}`}
                      onPress={() =>
                        setDraft({
                          ...draft,
                          sections: draft.sections.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Xmark width={16} height={16} aria-hidden />
                    </Button>
                  </li>
                ))}
              </ol>
            )}

            <div className="border-t border-separator pt-3">
              <Switch
                isSelected={draft.isDefault}
                isDisabled={isArchived}
                onChange={(isDefault) => setDraft({ ...draft, isDefault })}
              >
                {/* Content is the clickable label, so the switch goes inside it. */}
                <Switch.Content className="flex min-h-11 flex-row items-center justify-between gap-3">
                  <span>Use as default for new notes</span>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
            </div>

            {selected ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-separator pt-3">
                {isArchived ? (
                  <Button
                    variant="ghost"
                    className="h-11"
                    isDisabled={busy}
                    onPress={() => void restore(selected)}
                  >
                    Restore template
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      className="h-11"
                      isDisabled={busy || activeIndex <= 0}
                      onPress={() => void moveTemplate(selected, -1)}
                    >
                      Move up in list
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-11"
                      isDisabled={busy || activeIndex === active.length - 1}
                      onPress={() => void moveTemplate(selected, 1)}
                    >
                      Move down in list
                    </Button>
                    <Button
                      variant="ghost"
                      className="ml-auto h-11 text-danger"
                      // Save or undo edits first, so archiving never drops them.
                      isDisabled={busy || isDirty}
                      onPress={() => void archive(selected)}
                    >
                      Archive template
                    </Button>
                  </>
                )}
              </div>
            ) : null}
          </form>
        ) : (
          <div className={`${SETTINGS_CARD} items-start`}>
            <p className="text-sm text-muted">
              No templates yet. Add one to start notes with the same sections each time.
            </p>
          </div>
        )}
      </div>

      <AlertDialog.Backdrop
        isOpen={switchingTo !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setSwitchingTo(null);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>Discard your changes?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>Your edits to this template haven&apos;t been saved.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button
                variant="secondary"
                className="h-11"
                autoFocus
                onPress={() => setSwitchingTo(null)}
              >
                Keep editing
              </Button>
              <Button
                variant="danger"
                className="h-11"
                onPress={() => {
                  const id = switchingTo;
                  setSwitchingTo(null);
                  if (id !== null) open(id);
                }}
              >
                Discard changes
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </SettingsScreen>
  );
}

function TemplateList({
  label,
  templates,
  selectedId,
  onChoose,
}: {
  label: string;
  templates: readonly NoteTemplate[];
  selectedId: string | null;
  onChoose: (id: string) => void;
}) {
  if (templates.length === 0) return null;
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      {label === "Archived" ? <h2 className="text-sm font-medium text-muted">{label}</h2> : null}
      <ul className="flex flex-col divide-y divide-separator overflow-hidden rounded-lg border border-border bg-surface">
        {templates.map((template) => {
          const current = template.id === selectedId;
          return (
            <li key={template.id}>
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => onChoose(template.id)}
                className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current=true]:bg-accent-soft"
              >
                <span
                  className={`text-sm font-medium ${current ? "text-accent-soft-foreground" : ""}`}
                >
                  {template.name}
                </span>
                <span className="text-xs text-muted">
                  {sectionCount(template.sections.length)}
                  {template.isDefault ? " · default" : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
