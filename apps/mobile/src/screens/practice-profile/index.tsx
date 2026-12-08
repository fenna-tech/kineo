import {
  MAX_PATIENT_CUSTOM_DETAILS,
  PATIENT_FIELD_CHOICES,
  patientFieldGroupSchema,
  checkCustomPersonTerm,
  choiceWords,
  personTermSchema,
  personWords,
  type CustomPersonTermInput,
  type PersonTerm,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PracticeCustomField,
  practiceProfileDraftOf,
  samePracticeProfileDraft,
  type PracticeProfileDraft,
  FREQUENCIES,
  FREQUENCY_LABELS,
} from "@kineo/shared";
import { randomUUID } from "expo-crypto";
import { Button, TextField } from "heroui-native";
import { useState } from "react";
import { View } from "react-native";
import {
  CustomPersonTermFields,
  type CustomPersonTermErrors,
} from "@/components/custom-person-term-fields";
import { ChoiceRow, GroupLabel, ListCard, SwitchRow } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { SheetInput } from "@/components/sheet-input";
import { FormSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { useToast } from "@/components/toast";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

/** How each field is used, when it needs saying (as on desktop). */
const FIELD_HINTS: Partial<Record<PatientFieldGroup, string>> = {
  reason: "Never on invoices",
};

/** How each invoice default works, in the practice's words. */
function frequencyHint(frequency: InvoiceFrequency, singular: string, draftDay: number): string {
  if (frequency === "monthly") return `A draft per ${singular} on day ${draftDay} of each month`;
  if (frequency === "fortnightly") return "Two weeks of care on one invoice";
  return "Pick the visits for each invoice";
}

/**
 * Settings › Practice profile, as on desktop: what people are called, which fields each
 * person has, the practice's own fields and how invoices are made by default. Turning a
 * field off only hides it; nothing is removed.
 */
function PracticeProfileScreen() {
  const writer = usePracticeWriter();
  const { settings } = usePracticeData();
  const { toast } = useToast();
  const [saved, setSaved] = useState<PracticeProfileDraft>(() => practiceProfileDraftOf(settings));
  const [draft, setDraft] = useState<PracticeProfileDraft>(saved);
  const isDirty = !samePracticeProfileDraft(draft, saved);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [termErrors, setTermErrors] = useState<CustomPersonTermErrors | null>(null);
  // The practice's own words, kept when switching to a listed word and back.
  const [lastCustom, setLastCustom] = useState<CustomPersonTermInput>(
    saved.customPersonTerm ?? { singular: "", plural: "" },
  );
  const words = choiceWords(draft.personTerm, draft.customPersonTerm);

  function chooseTerm(term: PersonTerm | "other") {
    setTermErrors(null);
    if (term === "other") {
      setDraft((current) => ({
        ...current,
        customPersonTerm: current.customPersonTerm ?? lastCustom,
      }));
      return;
    }
    if (draft.customPersonTerm !== null) setLastCustom(draft.customPersonTerm);
    setDraft((current) => ({ ...current, personTerm: term, customPersonTerm: null }));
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

  async function save() {
    if (saving || !isDirty) return;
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
      const result = await writer.saveProfileSettings({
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
      subtitle="Sets the words, fields and invoice defaults. Turning a field off hides it; nothing is removed."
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
        <GroupLabel>People are called</GroupLabel>
        <ListCard label="People are called" role="radiogroup">
          {personTermSchema.options.map((term, index) => (
            <ChoiceRow
              key={term}
              first={index === 0}
              label={personWords(term).Plural}
              selected={draft.customPersonTerm === null && term === draft.personTerm}
              onPress={() => chooseTerm(term)}
            />
          ))}
          <ChoiceRow
            label="Other"
            caption="Type your own word"
            selected={draft.customPersonTerm !== null}
            onPress={() => chooseTerm("other")}
          />
        </ListCard>
        {draft.customPersonTerm !== null ? (
          <View className="pt-3">
            <CustomPersonTermFields
              value={draft.customPersonTerm}
              errors={termErrors}
              autoFocus={draft.customPersonTerm.singular === ""}
              onChange={(customPersonTerm) => {
                setTermErrors(null);
                setDraft((current) => ({ ...current, customPersonTerm }));
              }}
            />
          </View>
        ) : null}
      </View>
      <View className="gap-2">
        <GroupLabel>{`Fields on each ${words.singular}`}</GroupLabel>
        <ListCard label={`Fields on each ${words.singular}`}>
          {PATIENT_FIELD_CHOICES.map(({ group, label }, index) => {
            const hint = FIELD_HINTS[group];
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
        <GroupLabel>Your own fields</GroupLabel>
        <Text className="text-sm text-muted">
          {`Shown as an empty row on every ${words.singular}. You can still add one-off details to a single ${words.singular}.`}
        </Text>
        {draft.customFields.map((field, index) => {
          const name = field.label.trim() || `field ${index + 1}`;
          return (
            <ListCard key={field.id} label={`Field ${index + 1}`}>
              <View className="px-4 pt-3">
                <TextField isInvalid={fieldError !== null && field.label.trim() === ""}>
                  <SheetInput
                    value={field.label}
                    onChangeText={(label) => setField(field.id, { label })}
                    placeholder="Health card number"
                    autoCapitalize="sentences"
                    autoComplete="off"
                    accessibilityLabel={`Field ${index + 1} name`}
                  />
                </TextField>
              </View>
              <SwitchRow
                label="Goes on invoices"
                on={field.showOnInvoice}
                onChange={(showOnInvoice) => setField(field.id, { showOnInvoice })}
              />
              <Button
                variant="ghost"
                className="min-h-11 self-start"
                accessibilityLabel={`Remove ${name}`}
                onPress={() => {
                  setFieldError(null);
                  setDraft((current) => ({
                    ...current,
                    customFields: current.customFields.filter(({ id }) => id !== field.id),
                  }));
                }}
              >
                Remove
              </Button>
            </ListCard>
          );
        })}
        {fieldError ? (
          <Text accessibilityRole="alert" className="text-sm text-danger">
            {fieldError}
          </Text>
        ) : null}
        {draft.customFields.length < MAX_PATIENT_CUSTOM_DETAILS ? (
          <Button
            variant="ghost"
            className="-ml-4 min-h-11 self-start"
            onPress={() =>
              setDraft((current) => ({
                ...current,
                customFields: [
                  ...current.customFields,
                  { id: randomUUID(), label: "", showOnInvoice: false },
                ],
              }))
            }
          >
            <Button.Label className="text-link">Add a field</Button.Label>
          </Button>
        ) : null}
      </View>
      <View className="gap-2">
        <GroupLabel>Invoice default</GroupLabel>
        <ListCard label="Invoice default" role="radiogroup">
          {FREQUENCIES.map((key, index) => (
            <ChoiceRow
              key={key}
              first={index === 0}
              label={FREQUENCY_LABELS[key]}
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
