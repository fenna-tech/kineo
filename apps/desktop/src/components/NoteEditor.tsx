import { ChevronDown } from "@gravity-ui/icons";
import { Button, Dropdown, FieldError, Input, Label, TextField } from "@heroui/react";
import {
  dayInputValue,
  formatEdited,
  formatNoteTitle,
  isNoteLocked,
  localDateString,
  readVisitDateInput,
  sectionsToNoteText,
  visitItemsSummary,
  visitOnDate,
  visitSectionsSchema,
  type NoteTemplate,
  type NoteTemplateSection,
  type Patient,
  type Visit,
  type VisitItem,
  type VisitItemDraft,
  writtenSections,
  type SectionValues,
} from "@kineo/shared";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import { localSuggestionSource, type SuggestionNote } from "../suggestions/localSuggestionSource";
import {
  GhostText,
  NoteSuggestionProvider,
  SuggestionHint,
  SuggestionProblemLine,
  useNoteSuggestion,
} from "./NoteSuggestion";
import { useNoteSuggestionsOn } from "./NoteSuggestionsSection";
import { PendingButton } from "./PendingButton";
import { notify } from "./Toasts";
import { userMessage } from "./userMessage";
import { VisitDateDialog } from "./VisitDateDialog";
import { VisitItemsField } from "./VisitItemsField";

/** The key in the template menu for a plain note. */
export const BLANK_TEMPLATE_KEY = "blank";

/** The time of a saved timestamp, "09:12". */
function timeOf(timestamp: string): string {
  return formatEdited(timestamp).replace(/^Edited /, "");
}

/** A visit's saved items as editable drafts, in position order. */
function draftsFor(items: readonly VisitItem[], visitId: string): VisitItemDraft[] {
  return items
    .filter((item) => item.visitId === visitId)
    .toSorted((a, b) => a.position - b.position)
    .map(({ priceItemId, name, unitPriceCents, quantity }) => ({
      priceItemId,
      name,
      unitPriceCents,
      quantity,
    }));
}

const fieldClass =
  "relative rounded-xl border border-(--field-border) bg-(--field-background) focus-within:border-(--field-border-focus) focus-within:bg-(--field-focus)";
const textClass = "px-3 py-2.5 text-[15px] leading-6 break-words whitespace-pre-wrap";

/**
 * A growing text box. While a suggestion is showing it appears as ghost text after
 * what's typed; Tab accepts it and Esc dismisses it. With no suggestion, Tab types a
 * tab; Esc then Tab, or Shift+Tab, moves to another field, so it never traps the keyboard.
 */
function GrowingText({
  label,
  hidden,
  value,
  onChange,
  placeholder,
  minRows = 2,
}: {
  label: string;
  /** Hide the label visually (a plain note has one box and a heading above it). */
  hidden?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minRows?: number;
}) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);
  const { suggestion, accept, dismiss, warm, problem } = useNoteSuggestion(value, label, focused);
  // Esc arms the next Tab to move focus instead of typing a tab.
  const escaped = useRef(false);
  // Where the caret goes after a typed tab, once the new value is in the box.
  const caret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
    if (caret.current !== null) {
      box.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [value]);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={hidden ? "sr-only" : "text-sm font-medium text-muted"}>
        {label}
      </label>
      <div className={fieldClass}>
        <div aria-hidden className={`pointer-events-none absolute inset-0 ${textClass}`}>
          <span className="invisible">{value}</span>
          {focused ? <GhostText suggestion={suggestion} /> : null}
        </div>
        <textarea
          id={id}
          ref={ref}
          rows={minRows}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => {
            setFocused(true);
            warm();
          }}
          onBlur={() => {
            setFocused(false);
            escaped.current = false;
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              if (suggestion !== null) {
                event.preventDefault();
                dismiss();
              }
              escaped.current = true;
              return;
            }
            if (event.key !== "Tab") {
              if (event.key !== "Shift") escaped.current = false;
              return;
            }
            if (event.shiftKey) return;
            if (suggestion !== null) {
              const added = accept();
              if (added !== null) {
                event.preventDefault();
                onChange(value + added);
                return;
              }
            }
            if (escaped.current) {
              escaped.current = false;
              return;
            }
            event.preventDefault();
            const { selectionStart, selectionEnd } = event.currentTarget;
            caret.current = selectionStart + 1;
            onChange(`${value.slice(0, selectionStart)}\t${value.slice(selectionEnd)}`);
          }}
          className={`relative block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-(--field-placeholder) ${textClass}`}
        />
      </div>
      {focused ? <SuggestionHint suggestion={suggestion} /> : null}
      <SuggestionProblemLine problem={problem} />
    </div>
  );
}

function ChoiceSection({
  section,
  value,
  onChange,
}: {
  section: NoteTemplateSection;
  value: string;
  onChange: (value: string) => void;
}) {
  const labelId = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span id={labelId} className="w-28 shrink-0 text-sm font-medium text-muted">
        {section.label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {(section.options ?? []).map((option) => {
          const selected = value === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? "" : option)}
              className={`min-h-11 rounded-full border px-4 text-sm focus-visible:outline-2 focus-visible:outline-focus ${
                selected
                  ? "border-accent bg-accent-soft font-medium text-accent-soft-foreground"
                  : "border-(--field-border) bg-surface text-foreground hover:bg-(--subtle)"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MultiSection({
  section,
  value,
  onChange,
}: {
  section: NoteTemplateSection;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <legend className="sr-only">{section.label}</legend>
      <span aria-hidden className="w-28 shrink-0 text-sm font-medium text-muted">
        {section.label}
      </span>
      {(section.options ?? []).map((option) => (
        <label key={option} className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.includes(option)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...value, option]
                  : value.filter((chosen) => chosen !== option),
              )
            }
            className="size-4 accent-accent"
          />
          {option}
        </label>
      ))}
    </fieldset>
  );
}

function SectionField({
  section,
  value,
  onChange,
}: {
  section: NoteTemplateSection;
  value: string | string[] | undefined;
  onChange: (value: string | string[]) => void;
}) {
  if (section.kind === "choice") {
    return (
      <ChoiceSection
        section={section}
        value={typeof value === "string" ? value : ""}
        onChange={onChange}
      />
    );
  }
  if (section.kind === "multi") {
    return (
      <MultiSection
        section={section}
        value={Array.isArray(value) ? value : []}
        onChange={onChange}
      />
    );
  }
  return (
    <GrowingText
      label={section.label}
      value={typeof value === "string" ? value : ""}
      onChange={onChange}
      {...(section.hint === undefined ? {} : { placeholder: section.hint })}
    />
  );
}

export interface NoteEditorProps {
  patient: Patient;
  /** The visit being edited, or null to write a new note (or add to today's). */
  visit: Visit | null;
  /** What the practice calls a note: "note", "care note" or "shift note". */
  noteWord: string;
  /** The practice's templates that aren't archived. */
  templates: readonly NoteTemplate[];
  /** The selected template; null is a plain note. */
  templateId: string | null;
  onTemplateChange: (templateId: string | null) => void;
  /** Called as the template menu opens and closes. */
  onMenuOpenChange: (open: boolean) => void;
  /** After a note is saved. */
  onDone: () => void;
  /** Leave without saving. */
  onDiscard: () => void;
}

/**
 * The note card: today's date (or the visit's), a template menu, one field per
 * section of the template, the items for the visit and Save note. When a note
 * already exists for today it shows that note and adds to it or replaces it.
 */
export function NoteEditor({
  patient,
  visit,
  noteWord,
  templates,
  templateId,
  onTemplateChange,
  onMenuOpenChange,
  onDone,
  onDiscard,
}: NoteEditorProps) {
  const store = useStore();
  const { visits, invoices, visitItems, priceItems, noteTemplates } = usePracticeData();
  const today = localDateString(new Date());
  const todays = visit === null ? visitOnDate(visits, patient.id, today) : null;
  const target = visit ?? todays;
  const mode: "new" | "edit" | "append" = visit ? "edit" : todays ? "append" : "new";

  const template =
    templateId === null
      ? null
      : (noteTemplates.find((candidate) => candidate.id === templateId) ?? null);
  const invoiceStatus =
    target === null || target.invoiceId === null
      ? null
      : (invoices.find((invoice) => invoice.id === target.invoiceId)?.status ?? null);
  const locked = target !== null && isNoteLocked(invoiceStatus);
  const itemsEditable = mode !== "append" && (visit === null || visit.invoiceId === null);
  const suggestionsOn = useNoteSuggestionsOn();

  const [values, setValues] = useState<SectionValues>(() => ({ ...visit?.sections }));
  const [plain, setPlain] = useState(() => (visit && visit.templateId === null ? visit.note : ""));
  const [items, setItems] = useState<VisitItemDraft[]>(() =>
    visit ? draftsFor(visitItems, visit.id) : [],
  );
  const [how, setHow] = useState<"add" | "replace">("add");
  // The date typed for a new note; null while it's today.
  const [dateText, setDateText] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [redating, setRedating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const typedDate = dateText === null ? null : readVisitDateInput(dateText, today);
  const noteDate =
    mode === "new" ? (typedDate?.ok ? typedDate.value : today) : (target?.visitDate ?? today);
  const title = formatNoteTitle(noteDate, today);

  // Read by the suggestion source when it asks, so it never goes stale.
  const suggestionNote = useRef<SuggestionNote | null>(null);
  suggestionNote.current = {
    template: mode === "append" ? null : template,
    visits,
    visitId: target?.id ?? null,
    noteText: [
      todays?.note ?? "",
      plain,
      ...Object.values(values).flatMap((value) => (Array.isArray(value) ? value : [value])),
    ].join("\n"),
  };
  const suggestionSource = useMemo(
    () =>
      suggestionsOn
        ? localSuggestionSource(() => {
            if (suggestionNote.current === null) throw new Error("No note to suggest for.");
            return suggestionNote.current;
          })
        : null,
    [suggestionsOn],
  );
  const dateLabel =
    noteDate === today ? "today" : formatNoteTitle(noteDate, today).replace(/^Visit on /, "");
  const templateName = template === null ? "Blank note" : template.name;

  function fail(caught: unknown) {
    const message = userMessage(caught);
    if (message === null) throw caught;
    setError(message);
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      if (mode === "append" && todays) {
        if (how === "add") await store.addToNote(todays.id, plain);
        else await store.replaceNote(todays.id, plain);
      } else if (mode === "new") {
        let visitDate: string | undefined;
        if (typedDate) {
          if (!typedDate.ok) {
            setDateError(typedDate.message);
            return;
          }
          visitDate = typedDate.value;
        }
        if (template) {
          const sections = writtenSections(template, values);
          const parsed = visitSectionsSchema.safeParse(sections);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Check the sections of this note.");
            return;
          }
          await store.saveVisit(
            patient.id,
            sectionsToNoteText(sections, template),
            visitDate,
            items,
            { templateId: template.id, sections },
          );
        } else {
          await store.saveVisit(patient.id, plain, visitDate, items);
        }
      } else if (visit) {
        if (template) {
          const sections = writtenSections(template, values);
          const parsed = visitSectionsSchema.safeParse(sections);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Check the sections of this note.");
            return;
          }
          await store.saveVisitSections(visit.id, template.id, sections);
        } else {
          await store.replaceNote(visit.id, plain);
        }
        if (itemsEditable) await store.setVisitItems(visit.id, items);
      }
      notify("Note saved");
      onDone();
    } catch (caught) {
      fail(caught);
    } finally {
      setSaving(false);
    }
  }

  const heading = (
    <div className="flex min-w-0 flex-col gap-0.5">
      <h2 id="note-title" className="text-lg leading-7 font-semibold">
        {title}
      </h2>
      {mode === "append" && todays ? (
        <p className="text-[13px] text-muted">
          {`You saved a note for this visit at ${timeOf(todays.noteEditedAt)}`}
        </p>
      ) : mode === "new" && dateText !== null ? (
        <TextField
          autoFocus
          value={dateText}
          onChange={(value) => {
            setDateText(value);
            setDateError(null);
          }}
          isInvalid={dateError !== null}
          className="w-52"
        >
          <Label>Visit date</Label>
          <Input className="h-9" placeholder="e.g. 11 Nov 2026" autoComplete="off" />
          <FieldError>{dateError}</FieldError>
        </TextField>
      ) : (
        <p className="flex items-center text-[13px] text-muted">
          {`Visit date: ${dateLabel}`}
          {mode !== "append" && !locked && (visit === null || visit.invoiceId === null) ? (
            <>
              <span aria-hidden className="px-1.5">
                ·
              </span>
              <Button
                variant="ghost"
                className="h-8 min-h-0 px-1 text-[13px] text-accent"
                onPress={() => (visit ? setRedating(true) : setDateText(dayInputValue(today)))}
              >
                Change date
              </Button>
            </>
          ) : null}
        </p>
      )}
    </div>
  );

  const templateMenu =
    mode === "append" || locked ? null : (
      <Dropdown onOpenChange={onMenuOpenChange}>
        <Button variant="secondary" className="h-10 gap-2" aria-label={`Template, ${templateName}`}>
          {templateName}
          <ChevronDown width={14} height={14} aria-hidden />
        </Button>
        <Dropdown.Popover placement="bottom end" className="min-w-56">
          <Dropdown.Menu
            aria-label="Templates"
            selectionMode="single"
            selectedKeys={[templateId ?? BLANK_TEMPLATE_KEY]}
            onAction={(key) => onTemplateChange(key === BLANK_TEMPLATE_KEY ? null : String(key))}
          >
            {[
              ...templates.map((candidate) => ({ id: candidate.id, name: candidate.name })),
              { id: BLANK_TEMPLATE_KEY, name: "Blank note" },
            ].map((option) => (
              <Dropdown.Item
                key={option.id}
                id={option.id}
                textValue={option.name}
                className="min-h-11"
              >
                {option.name}
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    );

  const itemSummary = visitItemsSummary(
    visitItems.filter((item) => target !== null && item.visitId === target.id),
  );

  const card = (
    <section
      aria-labelledby="note-title"
      className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface"
    >
      <div className="flex items-start justify-between gap-4 border-b border-separator px-5 py-4">
        {heading}
        {mode === "append" ? (
          <div
            role="radiogroup"
            aria-label="How to save"
            className="flex rounded-lg bg-(--muted-fill) p-0.5"
          >
            {(
              [
                ["add", `Add to ${noteWord}`],
                ["replace", `Replace ${noteWord}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={how === key}
                onClick={() => setHow(key)}
                className={`min-h-9 rounded-md px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-focus ${
                  how === key ? "bg-surface font-medium shadow-surface" : "text-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          templateMenu
        )}
      </div>

      <div className="flex flex-col gap-5 px-5 py-5">
        {locked && target ? (
          <>
            <p role="status" className="text-sm text-muted">
              This visit is on a paid invoice, so its note is locked.
            </p>
            <p className="rounded-xl bg-(--subtle) px-4 py-3 text-[13px] leading-5 whitespace-pre-wrap">
              {target.note}
            </p>
          </>
        ) : mode === "append" && todays ? (
          <>
            <div className="flex flex-col gap-1 rounded-xl bg-(--subtle) px-4 py-3">
              <p className="text-xs text-muted">{`Saved at ${timeOf(todays.noteEditedAt)}`}</p>
              <p className="text-[13px] leading-5 whitespace-pre-wrap">{todays.note}</p>
            </div>
            <GrowingText
              label="Added now"
              value={plain}
              onChange={(value) => {
                setPlain(value);
                setError(null);
              }}
            />
          </>
        ) : template ? (
          template.sections.map((section) => (
            <SectionField
              key={section.id}
              section={section}
              value={values[section.id]}
              onChange={(value) => {
                setValues((previous) => ({ ...previous, [section.id]: value }));
                setError(null);
              }}
            />
          ))
        ) : (
          <GrowingText
            label="Note"
            hidden
            value={plain}
            minRows={8}
            placeholder="How did today go?"
            onChange={(value) => {
              setPlain(value);
              setError(null);
            }}
          />
        )}
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>

      {!locked && mode !== "append" ? (
        <div className="border-t border-separator px-5 py-4">
          {itemsEditable ? (
            <VisitItemsField items={items} onChange={setItems} priceItems={priceItems} />
          ) : (
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">Items for this visit</h3>
              <p className="text-sm text-muted">
                {itemSummary === ""
                  ? "No items. This visit is on an invoice, so change its lines there."
                  : `${itemSummary}. This visit is on an invoice, so change its lines there.`}
              </p>
            </div>
          )}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-4 border-t border-separator bg-(--subtle) px-5 py-3">
        <span className="text-[13px] text-muted">
          {target
            ? `Saved on this device · ${formatEdited(target.noteEditedAt).toLowerCase()}`
            : "Saved on this device"}
        </span>
        <div className="flex items-center gap-3">
          <Button variant="ghost" className="h-11" onPress={onDiscard}>
            {locked ? "Close" : "Discard"}
          </Button>
          {locked ? null : (
            <PendingButton
              variant="primary"
              className="h-11 px-5"
              pending={saving}
              pendingLabel="Saving…"
              onPress={() => void save()}
            >
              {mode === "append"
                ? how === "add"
                  ? `Add to ${noteWord}`
                  : `Replace ${noteWord}`
                : `Save ${noteWord}`}
            </PendingButton>
          )}
        </div>
      </div>
      {redating && visit ? (
        <VisitDateDialog visit={visit} inEditor onClose={() => setRedating(false)} />
      ) : null}
    </section>
  );

  // With suggestions off this adds no provider: the app has none above it, so there are
  // no suggestions; tests can supply their own source from outside.
  return suggestionSource ? (
    <NoteSuggestionProvider source={suggestionSource}>{card}</NoteSuggestionProvider>
  ) : (
    card
  );
}
