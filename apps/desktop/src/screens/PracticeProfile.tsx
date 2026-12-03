import { Heart, House, Pulse } from "@gravity-ui/icons";
import { Checkbox, Label, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  PRACTICE_PROFILES,
  PRACTICE_TYPES,
  patientFieldGroupSchema,
  personTermSchema,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type PracticeSettings,
  type PracticeType,
} from "@kineo/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { PendingButton } from "../components/PendingButton";
import { SETTINGS_CARD, SettingsScreen } from "../components/SettingsScreen";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

const TYPE_ICONS: Record<PracticeType, ReactNode> = {
  physio: <Pulse width={16} height={16} aria-hidden />,
  care_home: <House width={16} height={16} aria-hidden />,
  support_worker: <Heart width={16} height={16} aria-hidden />,
};

/** Each patient field group, as the practitioner sees it; `hint` says how it's used. */
const FIELD_GROUPS: Readonly<Record<PatientFieldGroup, { label: string; hint?: string }>> = {
  reason: { label: "Reason for visit", hint: "Never on invoices" },
  child_parents: { label: "Child and parent names" },
  contact: { label: "Email and phone" },
  custom: { label: "Custom details", hint: "You choose which go on invoices" },
  room: { label: "Room and wing" },
  stay_dates: { label: "Admission and discharge dates" },
  funding_source: { label: "Funding source" },
  contacts: { label: "Family or POA contacts" },
};

/** Shown in two columns: the clinic groups, then the care home ones. */
const FIELD_COLUMNS: readonly (readonly PatientFieldGroup[])[] = [
  ["reason", "child_parents", "contact", "custom"],
  ["room", "stay_dates", "funding_source", "contacts"],
];

const FREQUENCIES: readonly { key: InvoiceFrequency; label: string }[] = [
  { key: "per_visit", label: "Per visit" },
  { key: "monthly", label: "Monthly" },
  { key: "fortnightly", label: "Fortnightly" },
];

/** What the page edits. Words and fields are always shown as chosen, never as "default". */
interface ProfileDraft {
  practiceType: PracticeType;
  personTerm: PersonTerm;
  fieldGroups: readonly PatientFieldGroup[];
  billingPayers: readonly BillingPayer[];
  invoiceFrequency: InvoiceFrequency;
}

function draftFrom(settings: PracticeSettings): ProfileDraft {
  return {
    practiceType: settings.practiceType,
    personTerm: resolvedPersonTerm(settings),
    fieldGroups: resolvedFieldGroups(settings),
    billingPayers: settings.billingPayers,
    invoiceFrequency: settings.invoiceFrequency,
  };
}

function sameGroups(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
  return (
    a.practiceType === b.practiceType &&
    a.personTerm === b.personTerm &&
    sameGroups(a.fieldGroups, b.fieldGroups) &&
    sameGroups(a.billingPayers, b.billingPayers) &&
    a.invoiceFrequency === b.invoiceFrequency
  );
}

/**
 * Settings › Practice profile: the kind of practice, what people are called, which
 * fields each person has and how invoices are made by default. Switching only changes
 * words, fields and defaults; nothing is removed.
 */
export function PracticeProfile() {
  const store = useStore();
  const { settings } = usePracticeData();
  const [saved, setSaved] = useState<ProfileDraft>(() => draftFrom(settings));
  const [draft, setDraft] = useState<ProfileDraft>(saved);
  const [saving, setSaving] = useState(false);
  const isDirty = !sameDraft(draft, saved);
  const words = personWords(draft.personTerm);

  /**
   * A new kind of practice brings its own words, fields and invoice default. Who
   * invoices can go to isn't shown here, so it stays as it is.
   */
  function chooseType(practiceType: PracticeType) {
    if (practiceType === draft.practiceType) return;
    const profile = PRACTICE_PROFILES[practiceType];
    setDraft((current) => ({
      ...current,
      practiceType,
      personTerm: profile.personTerm,
      fieldGroups: profile.fieldGroups,
      invoiceFrequency: profile.invoiceFrequency,
    }));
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

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const profile = PRACTICE_PROFILES[draft.practiceType];
    setSaving(true);
    try {
      const result = await store.saveProfileSettings({
        practiceType: draft.practiceType,
        // The profile's own choice is saved as "default", so it follows the profile.
        personTerm: draft.personTerm === profile.personTerm ? null : draft.personTerm,
        patientFieldGroups: sameGroups(draft.fieldGroups, profile.fieldGroups)
          ? null
          : draft.fieldGroups,
        billingPayers: draft.billingPayers,
        invoiceFrequency: draft.invoiceFrequency,
        draftDay: settings.draftDay,
      });
      const next = draftFrom(result);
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
      subtitle="Sets the words, fields and invoice defaults. Nothing is removed when you switch."
      isDirty={isDirty}
      action={
        <PendingButton
          type="submit"
          form="practice-profile-form"
          variant="primary"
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
        <section aria-labelledby="practice-type-heading" className={SETTINGS_CARD}>
          <h2 id="practice-type-heading" className="text-base font-semibold">
            Type of practice
          </h2>
          <div
            role="radiogroup"
            aria-labelledby="practice-type-heading"
            className="grid grid-cols-3 gap-3 max-[1100px]:grid-cols-1"
          >
            {PRACTICE_TYPES.map((type) => {
              const selected = type === draft.practiceType;
              return (
                <label
                  key={type}
                  className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus ${selected ? "border-2 border-accent bg-accent-soft px-[11px] text-foreground" : "border border-border bg-surface hover:bg-(--muted-fill)"}`}
                >
                  <input
                    type="radio"
                    name="practice-type"
                    className="sr-only"
                    checked={selected}
                    onChange={() => chooseType(type)}
                  />
                  <span className={selected ? "text-accent" : "text-muted"}>
                    {TYPE_ICONS[type]}
                  </span>
                  {PRACTICE_PROFILES[type].label}
                </label>
              );
            })}
          </div>
        </section>

        <section
          aria-labelledby="person-term-heading"
          className={`${SETTINGS_CARD} flex-row flex-wrap items-center justify-between`}
        >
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
            selectedKeys={new Set<PersonTerm>([draft.personTerm])}
            onSelectionChange={(keys) => {
              const parsed = personTermSchema.safeParse([...keys][0]);
              if (parsed.success) {
                setDraft((current) => ({ ...current, personTerm: parsed.data }));
              }
            }}
          >
            {personTermSchema.options.map((term) => (
              <ToggleButton key={term} id={term} className="min-h-11">
                {personWords(term).Plural}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </section>

        <section aria-labelledby="fields-heading" className={SETTINGS_CARD}>
          <h2 id="fields-heading" className="text-base font-semibold">
            Fields on each {words.singular}
          </h2>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 max-[1100px]:grid-cols-1">
            {FIELD_COLUMNS.map((column) => (
              <div key={column[0]} className="flex flex-col gap-3">
                {column.map((group) => {
                  const { label, hint } = FIELD_GROUPS[group];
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
            ))}
          </div>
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
              const chosen = FREQUENCIES.find(({ key }) => key === [...keys][0]);
              if (chosen) setDraft((current) => ({ ...current, invoiceFrequency: chosen.key }));
            }}
          >
            {FREQUENCIES.map(({ key, label }) => (
              <ToggleButton key={key} id={key} className="min-h-11">
                {label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </section>
      </form>
    </SettingsScreen>
  );
}
