import {
  dayInputValue,
  formatDayMonth,
  formatEdited,
  formatNoteTitle,
  isNoteLocked,
  noteWords,
  readVisitDateInput,
  sectionsToNoteText,
  visitItemsSummary,
  visitOnDate,
  visitSectionsSchema,
  type NoteTemplate,
  type NoteTemplateSection,
  type Visit,
  type VisitItemDraft,
  type VisitSections,
} from "@kineo/shared";
import { router } from "expo-router";
import { BottomSheet, Button, FieldError, Input, Label, TextField } from "heroui-native";
import { useToast } from "@/components/toast";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { PatientSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { VisitDateSheet } from "@/components/visit-date-sheet";
import { PracticeGate, usePracticeData, usePracticeStore } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";
import { userMessage } from "@/utils/user-message";
import { visitStatus } from "@/utils/visits";
import { AcceptSuggestion, GhostText, useNoteSuggestion } from "./note-suggestion";
import { draftsFromItems, VisitItemsPicker } from "./visit-items";

/** What a section holds while it's being written: text, one choice, or several. */
type SectionValues = Record<string, string | string[]>;

/** The key in the template sheet for a plain note. */
export const BLANK_TEMPLATE_KEY = "blank";

const SAVE_FAILED = "The note couldn't be saved. Try again.";

/** Opens the note editor for a person: a new note, or `visitId`'s note to edit. */
export function openNote(patientId: string, visitId?: string): void {
  router.navigate({
    pathname: "/note/[patientId]",
    params: visitId ? { patientId, visit: visitId } : { patientId },
  });
}

/** The template a new note starts in: the default, else the first, else none (a plain note). */
export function startingTemplate(templates: readonly NoteTemplate[]): string | null {
  return (templates.find((template) => template.isDefault) ?? templates[0])?.id ?? null;
}

/** The time of a saved timestamp, "09:12". */
function timeOf(timestamp: string): string {
  return formatEdited(timestamp).replace(/^Edited /, "");
}

/** The sections worth saving: text that isn't empty, a choice made, or ticked options. */
function writtenSections(
  template: Pick<NoteTemplate, "sections">,
  values: SectionValues,
): NonNullable<VisitSections> {
  const written: NonNullable<VisitSections> = {};
  for (const section of template.sections) {
    const value = values[section.id];
    if (typeof value === "string") {
      if (value.trim() !== "") written[section.id] = value;
    } else if (Array.isArray(value) && value.length > 0) {
      written[section.id] = value;
    }
  }
  return written;
}

/** The suggestion showing in the focused section, and how to accept it. */
interface ActiveSuggestion {
  owner: string;
  suggestion: string;
  accept: () => void;
}

const textClass = "font-normal text-[15px] leading-6";

/**
 * A growing text box. While a suggestion is showing it appears as ghost text after
 * what's typed, and the editor offers "Accept suggestion" above the keyboard.
 */
function NoteText({
  label,
  hidden = false,
  value,
  onChange,
  placeholder,
  minHeight = 72,
  onSuggestion,
}: {
  label: string;
  /** Hide the label visually (a plain note has one box under the title). */
  hidden?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  minHeight?: number;
  onSuggestion: (active: ActiveSuggestion | null, owner: string) => void;
}) {
  const owner = useId();
  const colors = useThemeColors();
  const [focused, setFocused] = useState(false);
  const { suggestion, accept } = useNoteSuggestion(value, label);
  const shown = focused ? suggestion : null;

  // The latest text and handler, so accepting appends to what's there now.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };

  useEffect(() => {
    if (shown === null) {
      onSuggestion(null, owner);
      return undefined;
    }
    onSuggestion(
      {
        owner,
        suggestion: shown,
        accept: () => {
          const added = accept();
          if (added !== null) latest.current.onChange(latest.current.value + added);
        },
      },
      owner,
    );
    return () => onSuggestion(null, owner);
  }, [shown, owner, accept, onSuggestion]);

  return (
    <View className="gap-1.5">
      {hidden ? null : <Text className="text-sm font-medium text-muted">{label}</Text>}
      <View
        className={`rounded-md border ${
          focused ? "border-accent bg-surface" : "border-transparent bg-default"
        }`}
      >
        {shown ? (
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className={`absolute inset-0 px-3 py-2.5 ${textClass}`}
          >
            <Text style={{ color: "transparent" }}>{value}</Text>
            <GhostText suggestion={shown} />
          </Text>
        ) : null}
        <TextInput
          multiline
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={label}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          textAlignVertical="top"
          scrollEnabled={false}
          style={{ minHeight, color: colors.text, includeFontPadding: false }}
          className={`px-3 py-2.5 ${textClass}`}
        />
      </View>
    </View>
  );
}

/** One choice of a section's options, as pills. Tapping the chosen one clears it. */
function ChoiceSection({
  section,
  value,
  onChange,
}: {
  section: NoteTemplateSection;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={section.label}>
      <Text className="text-sm font-medium text-muted">{section.label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {(section.options ?? []).map((option) => {
          const selected = value === option;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(selected ? "" : option)}
              className={`min-h-11 justify-center rounded-full border px-4 ${
                selected ? "border-accent bg-accent-soft" : "border-border bg-surface"
              }`}
            >
              <Text
                className={`text-sm ${
                  selected ? "font-medium text-accent-soft-foreground" : "text-foreground"
                }`}
              >
                {option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Several of a section's options, as pills that tick on and off. */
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
    <View className="gap-2" accessibilityLabel={section.label}>
      <Text className="text-sm font-medium text-muted">{section.label}</Text>
      <View className="flex-row flex-wrap gap-2">
        {(section.options ?? []).map((option) => {
          const checked = value.includes(option);
          return (
            <Pressable
              key={option}
              accessibilityRole="checkbox"
              accessibilityLabel={option}
              accessibilityState={{ checked }}
              onPress={() =>
                onChange(checked ? value.filter((chosen) => chosen !== option) : [...value, option])
              }
              className={`min-h-11 justify-center rounded-full border px-4 ${
                checked ? "border-accent bg-accent-soft" : "border-border bg-surface"
              }`}
            >
              <Text
                className={`text-sm ${
                  checked ? "font-medium text-accent-soft-foreground" : "text-foreground"
                }`}
              >
                {checked ? `✓ ${option}` : option}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The ▾ after the template's name. */
function ChevronDown() {
  const colors = useThemeColors();
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M6 9l6 6 6-6"
        stroke={colors.mutedText}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The template sheet: the practice's templates, then Blank note. */
function TemplateSheet({
  templates,
  selected,
  onPick,
  onClose,
}: {
  templates: readonly NoteTemplate[];
  selected: string | null;
  onPick: (templateId: string | null) => void;
  onClose: () => void;
}) {
  const options = [
    ...templates.map((template) => ({ id: template.id, name: template.name })),
    { id: BLANK_TEMPLATE_KEY, name: "Blank note" },
  ];
  return (
    <BottomSheet
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content>
          <View className="gap-3 pb-6">
            <BottomSheet.Title>Template</BottomSheet.Title>
            <View
              accessibilityLabel="Templates"
              className="overflow-hidden rounded-lg border border-border bg-surface"
            >
              {options.map((option, index) => {
                const chosen = (selected ?? BLANK_TEMPLATE_KEY) === option.id;
                return (
                  <Pressable
                    key={option.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: chosen }}
                    onPress={() => {
                      onPick(option.id === BLANK_TEMPLATE_KEY ? null : option.id);
                      onClose();
                    }}
                    className={`min-h-12 flex-row items-center justify-between px-4 active:opacity-70 ${
                      index > 0 ? "border-t border-separator" : ""
                    }`}
                  >
                    <Text className={`text-[15px] ${chosen ? "font-medium" : ""} text-foreground`}>
                      {option.name}
                    </Text>
                    {chosen ? <Text className="text-accent">✓</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

/**
 * Writing a note: today's date (or the visit's) as the title, the template and
 * Change date under it, one field per section of the template, the items for the
 * visit, and Save pinned above the keyboard. When today already has a note it shows
 * that note and adds to it or replaces it. A note on a paid invoice is read-only.
 */
function NoteScreen({
  patientId,
  visit,
  today,
}: {
  patientId: string;
  visit: Visit | null;
  today: string;
}) {
  const store = usePracticeStore();
  const { toast } = useToast();
  const { patients, visits, invoices, visitItems, noteTemplates, settings } = usePracticeData();
  const patient = patients.find((candidate) => candidate.id === patientId);
  const word = noteWords(settings.practiceType).singular;
  const templates = useMemo(
    () =>
      noteTemplates
        .filter((template) => template.archivedAt === null)
        .toSorted((a, b) => a.position - b.position),
    [noteTemplates],
  );
  // Fixed when the screen opens, so saving today's first note doesn't flip it to "add to".
  const [todays] = useState(() =>
    visit === null ? (visitOnDate(visits, patientId, today) ?? null) : null,
  );
  const target = visit ?? todays;
  const mode: "new" | "edit" | "append" = visit ? "edit" : todays ? "append" : "new";

  const [templateId, setTemplateId] = useState<string | null>(() => {
    if (visit) {
      return noteTemplates.some((template) => template.id === visit.templateId)
        ? visit.templateId
        : null;
    }
    return startingTemplate(templates);
  });
  const template =
    templateId === null
      ? null
      : (noteTemplates.find((candidate) => candidate.id === templateId) ?? null);
  const status = target === null ? "uninvoiced" : visitStatus(target, invoices);
  const locked = target !== null && isNoteLocked(status === "uninvoiced" ? null : status);
  const itemsEditable = mode === "new" || (mode === "edit" && visit?.invoiceId === null);

  const [values, setValues] = useState<SectionValues>(() => ({ ...visit?.sections }));
  const [plain, setPlain] = useState(() => (visit && visit.templateId === null ? visit.note : ""));
  const [items, setItems] = useState<VisitItemDraft[]>(() =>
    visit ? draftsFromItems(visitItems.filter((item) => item.visitId === visit.id)) : [],
  );
  const [how, setHow] = useState<"add" | "replace">("add");
  // The date typed for a new note; null while it's today.
  const [dateText, setDateText] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [redating, setRedating] = useState(false);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<ActiveSuggestion | null>(null);

  // A section reports its suggestion while focused; only its owner clears it.
  const onSuggestion = useMemo(
    () => (next: ActiveSuggestion | null, owner: string) =>
      setActive((current) => {
        if (next !== null) return next;
        return current?.owner === owner ? null : current;
      }),
    [],
  );

  if (!patient) {
    return (
      <Screen back title="Not found">
        <Text className="text-muted">
          This person isn't on this phone any more. Go back and pick someone else.
        </Text>
      </Screen>
    );
  }

  const typedDate = dateText === null ? null : readVisitDateInput(dateText, today);
  const noteDate =
    mode === "new" ? (typedDate?.ok ? typedDate.value : today) : (target?.visitDate ?? today);
  const title = formatNoteTitle(noteDate, today);
  const templateName = template === null ? "Blank note" : template.name;
  const canRedate = mode !== "append" && !locked && (visit === null || visit.invoiceId === null);

  function clearError() {
    if (error) setError(null);
  }

  /** Checks the template's sections; null (with the error shown) when they don't fit. */
  function sectionsToSave(chosen: NoteTemplate) {
    const sections = writtenSections(chosen, values);
    if (Object.keys(sections).length === 0) {
      setError(`Write something in the ${word} before saving.`);
      return null;
    }
    const parsed = visitSectionsSchema.safeParse(sections);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the sections of this note.");
      return null;
    }
    return sections;
  }

  async function save() {
    if (saving || !patient) return;
    setError(null);
    let visitDate: string | undefined;
    if (mode === "new" && typedDate) {
      if (!typedDate.ok) {
        setDateError(typedDate.message);
        return;
      }
      visitDate = typedDate.value;
    }
    setSaving(true);
    try {
      if (mode === "append" && todays) {
        if (how === "add") await store.writer.addToNote(todays.id, plain);
        else await store.writer.replaceNote(todays.id, plain);
      } else if (mode === "new") {
        if (template) {
          const sections = sectionsToSave(template);
          if (sections === null) return;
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
          const sections = sectionsToSave(template);
          if (sections === null) return;
          await store.saveVisitSections(visit.id, template.id, sections);
        } else {
          await store.writer.replaceNote(visit.id, plain);
        }
        if (itemsEditable) await store.writer.setVisitItems(visit.id, items);
      }
      toast.show(
        mode === "append" && how === "add" ? `Added to ${word}` : `${capital(word)} saved`,
      );
      if (router.canGoBack()) router.back();
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      setError(userMessage(caught) ?? SAVE_FAILED);
    } finally {
      setSaving(false);
    }
  }

  const saveLabel =
    mode === "append" ? (how === "add" ? `Add to ${word}` : `Replace ${word}`) : `Save ${word}`;

  const footer = locked ? null : (
    <View className="gap-2">
      <AcceptSuggestion suggestion={active?.suggestion ?? null} onAccept={() => active?.accept()} />
      <PendingButton
        pending={saving}
        pendingLabel="Saving…"
        label={saveLabel}
        className="min-h-12 w-full"
        onPress={() => void save()}
      />
    </View>
  );

  const itemSummary = visitItemsSummary(
    visitItems.filter((item) => target !== null && item.visitId === target.id),
  );

  return (
    <Screen
      back
      backLabel={`Back to ${patient.fullName}`}
      eyebrow={patient.fullName}
      title={title}
      footer={footer}
    >
      {/* Under the title: the template and the date. */}
      {mode === "append" && todays ? (
        <View className="gap-3">
          <Text className="text-[13px] text-muted">
            {`You saved a ${word} for this visit at ${timeOf(todays.noteEditedAt)}`}
          </Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="How to save"
            className="flex-row rounded-md bg-default p-0.5"
          >
            {(
              [
                ["add", `Add to ${word}`],
                ["replace", `Replace ${word}`],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityState={{ checked: how === key }}
                onPress={() => setHow(key)}
                className={`min-h-11 flex-1 items-center justify-center rounded ${
                  how === key ? "bg-surface" : ""
                }`}
              >
                <Text
                  className={`text-sm ${how === key ? "font-medium text-foreground" : "text-muted"}`}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <View className="-mt-4 flex-row flex-wrap items-center gap-x-1">
          {locked ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Template, ${templateName}`}
              onPress={() => setPicking(true)}
              className="min-h-11 flex-row items-center gap-1 pr-2 active:opacity-70"
            >
              <Text className="text-sm font-medium text-muted">{templateName}</Text>
              <ChevronDown />
            </Pressable>
          )}
          {canRedate && dateText === null ? (
            <Button
              variant="ghost"
              className="min-h-11 px-1"
              onPress={() => (visit ? setRedating(true) : setDateText(dayInputValue(today)))}
            >
              <Button.Label className="text-sm text-link">Change date</Button.Label>
            </Button>
          ) : null}
        </View>
      )}
      {mode === "new" && dateText !== null ? (
        <View className="flex-row items-start gap-2">
          <TextField isInvalid={dateError !== null} className="flex-1">
            <Label>Visit date</Label>
            <Input
              value={dateText}
              onChangeText={(next) => {
                setDateText(next);
                setDateError(null);
              }}
              placeholder="e.g. 11 Nov 2026"
              autoCorrect={false}
              autoComplete="off"
              accessibilityLabel="Visit date"
            />
            <FieldError>{dateError}</FieldError>
          </TextField>
          <Button
            variant="ghost"
            className="mt-6 min-h-11"
            onPress={() => {
              setDateText(null);
              setDateError(null);
            }}
          >
            Use today
          </Button>
        </View>
      ) : null}

      {locked && target ? (
        <View className="gap-3">
          <Text accessibilityRole="text" className="text-sm text-muted">
            This visit is on a paid invoice, so its {word} is locked.
          </Text>
          <Text className="rounded-lg bg-default px-4 py-3 text-[15px] leading-6 text-foreground">
            {target.note}
          </Text>
        </View>
      ) : mode === "append" && todays ? (
        <>
          <View className="gap-1 rounded-lg bg-default px-4 py-3">
            <Text className="text-xs text-muted">{`Saved at ${timeOf(todays.noteEditedAt)}`}</Text>
            <Text className="text-[15px] leading-6 text-foreground">{todays.note}</Text>
          </View>
          <NoteText
            label="Added now"
            value={plain}
            onChange={(next) => {
              setPlain(next);
              clearError();
            }}
            onSuggestion={onSuggestion}
          />
        </>
      ) : template ? (
        <View className="gap-5">
          {template.sections.map((section) => {
            const value = values[section.id];
            const change = (next: string | string[]) => {
              setValues((previous) => ({ ...previous, [section.id]: next }));
              clearError();
            };
            if (section.kind === "choice") {
              return (
                <ChoiceSection
                  key={section.id}
                  section={section}
                  value={typeof value === "string" ? value : ""}
                  onChange={change}
                />
              );
            }
            if (section.kind === "multi") {
              return (
                <MultiSection
                  key={section.id}
                  section={section}
                  value={Array.isArray(value) ? value : []}
                  onChange={change}
                />
              );
            }
            return (
              <NoteText
                key={section.id}
                label={section.label}
                value={typeof value === "string" ? value : ""}
                onChange={change}
                placeholder={section.hint}
                onSuggestion={onSuggestion}
              />
            );
          })}
        </View>
      ) : (
        <NoteText
          label={capital(word)}
          hidden
          value={plain}
          minHeight={200}
          placeholder="How did today go?"
          onChange={(next) => {
            setPlain(next);
            clearError();
          }}
          onSuggestion={onSuggestion}
        />
      )}

      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-danger">
          {error}
        </Text>
      ) : null}

      {locked || mode === "append" ? null : itemsEditable ? (
        <VisitItemsPicker items={items} onChange={setItems} disabled={saving} />
      ) : (
        <View className="gap-1">
          <Text className="text-sm font-medium text-foreground">Items for this visit</Text>
          <Text className="text-sm text-muted">
            {itemSummary === ""
              ? "No items. This visit is on an invoice, so change its lines there."
              : `${itemSummary}. This visit is on an invoice, so change its lines there.`}
          </Text>
        </View>
      )}

      {target && mode === "edit" && !locked ? (
        <Text className="text-[13px] text-muted">
          {`Saved on this phone · ${formatEdited(target.noteEditedAt).toLowerCase()} · ${formatDayMonth(target.visitDate, today)}`}
        </Text>
      ) : null}

      {picking ? (
        <TemplateSheet
          templates={templates}
          selected={templateId}
          onPick={(next) => {
            setTemplateId(next);
            clearError();
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
      {redating && visit ? (
        <VisitDateSheet visit={visit} today={today} onClose={() => setRedating(false)} />
      ) : null}
    </Screen>
  );
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * The note editor, behind a skeleton until the practice has been read. `visitId`
 * edits that visit's note; without it, a new note (or today's, to add to).
 */
export function PatientNote({
  patientId,
  visitId,
  today = new Date(),
}: {
  patientId: string;
  visitId?: string | undefined;
  today?: Date;
}) {
  return (
    <PracticeGate skeleton={(showBlocks) => <PatientSkeleton showBlocks={showBlocks} />}>
      <ChosenVisit patientId={patientId} visitId={visitId} today={localDate(today)} />
    </PracticeGate>
  );
}

function ChosenVisit({
  patientId,
  visitId,
  today,
}: {
  patientId: string;
  visitId: string | undefined;
  today: string;
}) {
  const { visits } = usePracticeData();
  const chosen =
    visitId === undefined
      ? null
      : (visits.find((visit) => visit.id === visitId && visit.patientId === patientId) ?? null);
  // Remount when another visit is chosen, so the editor starts from that visit.
  return (
    <NoteScreen key={chosen?.id ?? "new"} patientId={patientId} visit={chosen} today={today} />
  );
}
