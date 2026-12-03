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
import { useState } from "react";
import { View } from "react-native";
import { ChoiceRow, GroupLabel, ListCard, SwitchRow } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { FormSkeleton } from "@/components/skeletons";
import { useToast } from "@/components/toast";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

/** Each patient field group as the practitioner sees it; `hint` says how it's used (as on desktop). */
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

/** How each invoice default works, in the practice's words. */
function frequencyHint(frequency: InvoiceFrequency, singular: string, draftDay: number): string {
  if (frequency === "monthly") return `A draft per ${singular} on day ${draftDay} of each month`;
  if (frequency === "fortnightly") return "Two weeks of care on one invoice";
  return "Pick the visits for each invoice";
}

/**
 * Settings › Practice profile, as on desktop: the kind of practice, what people are
 * called, which fields each person has and how invoices are made by default. Switching
 * only changes words, fields and defaults; nothing is removed.
 */
function PracticeProfileScreen() {
  const writer = usePracticeWriter();
  const { settings } = usePracticeData();
  const { toast } = useToast();
  const [saved, setSaved] = useState<ProfileDraft>(() => draftFrom(settings));
  const [draft, setDraft] = useState<ProfileDraft>(saved);
  const isDirty = !sameDraft(draft, saved);
  const [saving, setSaving] = useState(false);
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

  async function save() {
    if (saving || !isDirty) return;
    const profile = PRACTICE_PROFILES[draft.practiceType];
    setSaving(true);
    try {
      const result = await writer.saveProfileSettings({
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
      toast.show("Practice profile saved");
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "Your practice profile couldn't be saved. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      backText="Settings"
      title="Practice profile"
      subtitle="Sets the words, fields and invoice defaults. Nothing is removed when you switch."
      footer={
        <PendingButton
          className="min-h-12 w-full"
          pending={saving}
          pendingLabel="Saving…"
          label="Save changes"
          isDisabled={!isDirty}
          onPress={() => void save()}
        />
      }
    >
      <View className="gap-2">
        <GroupLabel>Type of practice</GroupLabel>
        <ListCard label="Type of practice" role="radiogroup">
          {PRACTICE_TYPES.map((type, index) => (
            <ChoiceRow
              key={type}
              first={index === 0}
              label={PRACTICE_PROFILES[type].label}
              caption={PRACTICE_PROFILES[type].description}
              selected={type === draft.practiceType}
              onPress={() => chooseType(type)}
            />
          ))}
        </ListCard>
      </View>
      <View className="gap-2">
        <GroupLabel>People are called</GroupLabel>
        <ListCard label="People are called" role="radiogroup">
          {personTermSchema.options.map((term, index) => (
            <ChoiceRow
              key={term}
              first={index === 0}
              label={personWords(term).Plural}
              selected={term === draft.personTerm}
              onPress={() => setDraft((current) => ({ ...current, personTerm: term }))}
            />
          ))}
        </ListCard>
      </View>
      <View className="gap-2">
        <GroupLabel>{`Fields on each ${words.singular}`}</GroupLabel>
        <ListCard label={`Fields on each ${words.singular}`}>
          {patientFieldGroupSchema.options.map((group, index) => {
            const { label, hint } = FIELD_GROUPS[group];
            return (
              <SwitchRow
                key={group}
                first={index === 0}
                label={label}
                {...(hint ? { caption: hint } : {})}
                on={draft.fieldGroups.includes(group)}
                onChange={(on) => toggleGroup(group, on)}
              />
            );
          })}
        </ListCard>
      </View>
      <View className="gap-2">
        <GroupLabel>Invoice default</GroupLabel>
        <ListCard label="Invoice default" role="radiogroup">
          {FREQUENCIES.map(({ key, label }, index) => (
            <ChoiceRow
              key={key}
              first={index === 0}
              label={label}
              caption={frequencyHint(key, words.singular, settings.draftDay)}
              selected={key === draft.invoiceFrequency}
              onPress={() => setDraft((current) => ({ ...current, invoiceFrequency: key }))}
            />
          ))}
        </ListCard>
      </View>
    </Screen>
  );
}

/** Practice profile, behind a skeleton in its shape until the practice has been read. */
export function PracticeProfile() {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <FormSkeleton title="Practice profile" backText="Settings" showBlocks={showBlocks} />
      )}
    >
      <PracticeProfileScreen />
    </PracticeGate>
  );
}
