import { Plus, TrashBin } from "@gravity-ui/icons";
import {
  Button,
  Checkbox,
  Input,
  Label,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import {
  MAX_PATIENT_CUSTOM_DETAILS,
  PATIENT_FIELD_CHOICES,
  patientFieldGroupSchema,
  checkCustomPersonTerm,
  choiceWords,
  personTermSchema,
  personWords,
  type CustomPersonTermInput,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PracticeCustomField,
  practiceProfileDraftOf,
  samePracticeProfileDraft,
  type PracticeProfileDraft,
  FREQUENCIES,
  FREQUENCY_LABELS,
} from "@kineo/shared";
import { useState, type FormEvent } from "react";
import {
  CustomPersonTermFields,
  type CustomPersonTermErrors,
} from "../components/CustomPersonTermFields";
import { PendingButton } from "../components/PendingButton";
import { SETTINGS_CARD, SettingsScreen } from "../components/SettingsScreen";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

/** How each field is used, when it needs saying. */
const FIELD_HINTS: Partial<Record<PatientFieldGroup, string>> = {
  reason: "Never on invoices",
};

/**
 * Settings › Practice profile: what people are called, which fields each person has,
 * the practice's own fields and how invoices are made by default. Turning a field off
 * only hides it; nothing is removed.
 */
export function PracticeProfile() {
  const store = useStore();
  const { settings } = usePracticeData();
  const [saved, setSaved] = useState<PracticeProfileDraft>(() => practiceProfileDraftOf(settings));
  const [draft, setDraft] = useState<PracticeProfileDraft>(saved);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [termErrors, setTermErrors] = useState<CustomPersonTermErrors | null>(null);
  // The practice's own words, kept when switching to a listed word and back.
  const [lastCustom, setLastCustom] = useState<CustomPersonTermInput>(
    saved.customPersonTerm ?? { singular: "", plural: "" },
  );
  const isDirty = !samePracticeProfileDraft(draft, saved);
  const words = choiceWords(draft.personTerm, draft.customPersonTerm);

  function chooseTerm(key: unknown) {
    setTermErrors(null);
    if (key === "other") {
      setDraft((current) => ({
        ...current,
        customPersonTerm: current.customPersonTerm ?? lastCustom,
      }));
      return;
    }
    const parsed = personTermSchema.safeParse(key);
    if (!parsed.success) return;
    if (draft.customPersonTerm !== null) setLastCustom(draft.customPersonTerm);
    setDraft((current) => ({ ...current, personTerm: parsed.data, customPersonTerm: null }));
  }

  function toggleGroup(group: PatientFieldGroup, on: boolean) {
    setDraft((current) => {
      const chosen = new Set(current.fieldGroups);
      if (on) chosen.add(group);
      else chosen.delete(group);
      return {
        ...current,
        fieldGroups: patientFieldGroupSchema.options.filter((option) => chosen.has(option)),
      };
    });
  }

  function setField(id: string, change: Partial<PracticeCustomField>) {
    setFieldError(null);
    setDraft((current) => ({
      ...current,
      customFields: current.customFields.map((field) =>
        field.id === id ? { ...field, ...change } : field,
      ),
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    let customPersonTerm = draft.customPersonTerm;
    if (customPersonTerm !== null) {
      const checked = checkCustomPersonTerm(customPersonTerm);
      if (!checked.ok) {
        setTermErrors(checked);
        return;
      }
      customPersonTerm = checked.value;
    }
    const customFields = draft.customFields.map((field) => ({
      ...field,
      label: field.label.trim(),
    }));
    const names = customFields.map((field) => field.label.toLowerCase());
    if (names.includes("")) {
      setFieldError("Give each of your own fields a name, or remove it.");
      return;
    }
    if (new Set(names).size !== names.length) {
      setFieldError("Give each of your own fields its own name.");
      return;
    }
    setSaving(true);
    try {
      const result = await store.saveProfileSettings({
        personTerm: draft.personTerm,
        customPersonTerm,
        patientFieldGroups: draft.fieldGroups,
        customFields,
        billingPayers: draft.billingPayers,
        invoiceFrequency: draft.invoiceFrequency,
        draftDay: settings.draftDay,
      });
      const next = practiceProfileDraftOf(result);
      setSaved(next);
      setDraft(next);
      notify("Practice profile saved");
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsScreen
      title="Practice profile"
      subtitle="Sets the words, fields and invoice defaults. Turning a field off hides it; nothing is removed."
      isDirty={isDirty}
      action={
        <PendingButton
          type="submit"
          form="practice-profile-form"
          variant="primary"
          isDisabled={!isDirty}
          className="h-11 px-4"
          pending={saving}
          pendingLabel="Saving…"
        >
          Save changes
        </PendingButton>
      }
    >
      <form
        id="practice-profile-form"
        aria-label="Practice profile"
        className="flex flex-col gap-4"
        onSubmit={(event) => void save(event)}
        noValidate
      >
        <section aria-labelledby="person-term-heading" className={SETTINGS_CARD}>
          <div className="flex flex-row flex-wrap items-center justify-between gap-4">
            <span className="flex flex-col gap-0.5">
              <h2 id="person-term-heading" className="text-base font-semibold">
                People are called
              </h2>
              <span className="text-sm text-muted">
                Used in the sidebar, search, lists and invoices.
              </span>
            </span>
            <ToggleButtonGroup
              aria-labelledby="person-term-heading"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={
                new Set<string>([draft.customPersonTerm === null ? draft.personTerm : "other"])
              }
              onSelectionChange={(keys) => chooseTerm([...keys][0])}
            >
              {personTermSchema.options.map((term) => (
                <ToggleButton key={term} id={term} className="min-h-11">
                  {personWords(term).Plural}
                </ToggleButton>
              ))}
              <ToggleButton id="other" className="min-h-11">
                Other
              </ToggleButton>
            </ToggleButtonGroup>
          </div>
          {draft.customPersonTerm !== null ? (
            <CustomPersonTermFields
              value={draft.customPersonTerm}
              errors={termErrors}
              autoFocus={draft.customPersonTerm.singular === ""}
              onChange={(customPersonTerm) => {
                setTermErrors(null);
                setDraft((current) => ({ ...current, customPersonTerm }));
              }}
            />
          ) : null}
        </section>

        <section aria-labelledby="fields-heading" className={SETTINGS_CARD}>
          <h2 id="fields-heading" className="text-base font-semibold">
            Fields on each {words.singular}
          </h2>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 max-[1100px]:grid-cols-1">
            {PATIENT_FIELD_CHOICES.map(({ group, label }) => {
              const hint = FIELD_HINTS[group];
              return (
                <Checkbox
                  key={group}
                  isSelected={draft.fieldGroups.includes(group)}
                  onChange={(on) => toggleGroup(group, on)}
                >
                  <Checkbox.Content className="flex min-h-11 flex-row items-start gap-2.5 py-1">
                    <Checkbox.Control className="mt-0.5">
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <span className="flex flex-col">
                      <Label className="text-sm">{label}</Label>
                      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
                    </span>
                  </Checkbox.Content>
                </Checkbox>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="own-fields-heading" className={SETTINGS_CARD}>
          <span className="flex flex-col gap-0.5">
            <h2 id="own-fields-heading" className="text-base font-semibold">
              Your own fields
            </h2>
            <span className="text-sm text-muted">
              Shown as an empty row on every {words.singular}. You can still add one-off details to
              a single {words.singular}.
            </span>
          </span>
          {draft.customFields.map((field, index) => (
            <div key={field.id} className="flex items-center gap-3">
              <TextField
                className="flex-1"
                value={field.label}
                onChange={(label) => setField(field.id, { label })}
                isInvalid={fieldError !== null && field.label.trim() === ""}
                aria-label={`Field ${index + 1} name`}
              >
                <Input className="h-11" placeholder="Health card number" autoComplete="off" />
              </TextField>
              <Switch
                isSelected={field.showOnInvoice}
                onChange={(showOnInvoice) => setField(field.id, { showOnInvoice })}
                aria-label={`${field.label.trim() || `Field ${index + 1}`} goes on invoices`}
              >
                <Switch.Content className="flex min-h-11 flex-row items-center gap-3">
                  <span className="text-sm text-muted">Goes on invoices</span>
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch.Content>
              </Switch>
              <Button
                isIconOnly
                variant="ghost"
                className="size-11 min-w-11"
                aria-label={`Remove ${field.label.trim() || `field ${index + 1}`}`}
                onPress={() => {
                  setFieldError(null);
                  setDraft((current) => ({
                    ...current,
                    customFields: current.customFields.filter(({ id }) => id !== field.id),
                  }));
                }}
              >
                <TrashBin width={18} height={18} aria-hidden />
              </Button>
            </div>
          ))}
          {fieldError ? (
            <p role="alert" className="text-sm text-danger">
              {fieldError}
            </p>
          ) : null}
          {draft.customFields.length < MAX_PATIENT_CUSTOM_DETAILS ? (
            <div>
              <Button
                variant="ghost"
                className="-ml-3 h-11"
                onPress={() =>
                  setDraft((current) => ({
                    ...current,
                    customFields: [
                      ...current.customFields,
                      { id: crypto.randomUUID(), label: "", showOnInvoice: false },
                    ],
                  }))
                }
              >
                <Plus width={16} height={16} aria-hidden />
                Add a field
              </Button>
            </div>
          ) : null}
        </section>

        <section
          aria-labelledby="frequency-heading"
          className={`${SETTINGS_CARD} flex-row flex-wrap items-center justify-between`}
        >
          <span className="flex flex-col gap-0.5">
            <h2 id="frequency-heading" className="text-base font-semibold">
              Invoice default
            </h2>
            <span className="text-sm text-muted">
              Per visit picks visits by hand. Monthly makes a draft per {words.singular} on day{" "}
              {settings.draftDay} of each month. Fortnightly gathers two weeks of care into one
              invoice.
            </span>
          </span>
          <ToggleButtonGroup
            aria-labelledby="frequency-heading"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={new Set<InvoiceFrequency>([draft.invoiceFrequency])}
            onSelectionChange={(keys) => {
              const chosen = FREQUENCIES.find((key) => key === [...keys][0]);
              if (chosen) setDraft((current) => ({ ...current, invoiceFrequency: chosen }));
            }}
          >
            {FREQUENCIES.map((key) => (
              <ToggleButton key={key} id={key} className="min-h-11">
                {FREQUENCY_LABELS[key]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </section>
      </form>
    </SettingsScreen>
  );
}
