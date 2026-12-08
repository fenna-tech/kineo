import {
  DEFAULT_FIELD_GROUPS,
  MAX_DRAFT_DAY,
  MIN_DRAFT_DAY,
  PATIENT_FIELD_CHOICES,
  PROFILE_FIELD_KEYS,
  patientFieldGroupSchema,
  checkCustomPersonTerm,
  choiceWords,
  personTermSchema,
  personWords,
  profileErrors,
  resolvedPersonTerm,
  type CustomPersonTermInput,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type ProfileFieldKey,
  type ProfileFields,
  FREQUENCIES,
  FREQUENCY_LABELS,
  PAYERS,
  ordinal,
  payerLabel,
} from "@kineo/shared";
import { BottomSheet, Button, Checkbox } from "heroui-native";
import { useToast } from "@/components/toast";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import {
  CustomPersonTermFields,
  type CustomPersonTermErrors,
} from "@/components/custom-person-term-fields";
import { ChoiceRow, GroupLabel, ListCard, SwitchRow } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { ProfileFieldInputs } from "@/components/profile-fields";
import { ScreenLayout } from "@/components/screen";
import { Text } from "@/components/text";
import { usePracticeData, usePracticeStore, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

const STEPS = 3;
const DRAFT_DAYS = Array.from(
  { length: MAX_DRAFT_DAY - MIN_DRAFT_DAY + 1 },
  (_, index) => MIN_DRAFT_DAY + index,
);

/** Three bars at the top: the ones up to the current step are filled. */
function Progress({ step }: { step: number }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of ${STEPS}`}
      accessibilityValue={{ min: 1, max: STEPS, now: step }}
      className="flex-row gap-1.5"
    >
      {Array.from({ length: STEPS }, (_, index) => (
        <View
          key={index}
          className={`h-1 flex-1 rounded-full ${index < step ? "bg-accent" : "bg-default"}`}
        />
      ))}
    </View>
  );
}

/** One payer in the grouped list; the whole row is the target. */
function PayerRow({
  label,
  checked,
  last,
  onToggle,
}: {
  label: string;
  checked: boolean;
  last: boolean;
  onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onToggle}
      className={`min-h-12 flex-row items-center gap-3 px-4 ${last ? "" : "border-b border-border"}`}
    >
      <Checkbox
        isSelected={checked}
        onSelectedChange={onToggle}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Text className="text-foreground">{label}</Text>
    </Pressable>
  );
}

/** Per visit / Monthly / Fortnightly. */
function Segmented({
  value,
  onChange,
}: {
  value: InvoiceFrequency;
  onChange: (value: InvoiceFrequency) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="How often you invoice"
      className="flex-row rounded-xl bg-default p-1"
    >
      {FREQUENCIES.map((option) => {
        const selected = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={FREQUENCY_LABELS[option]}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option)}
            className={`min-h-11 flex-1 items-center justify-center rounded-lg ${
              selected ? "bg-surface" : ""
            }`}
          >
            <Text className={selected ? "font-medium text-foreground" : "text-muted"}>
              {FREQUENCY_LABELS[option]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "Create drafts on": the day of the month a monthly run makes its drafts, 1 to 28. */
function DraftDay({ day, onChange }: { day: number; onChange: (day: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Create drafts on"
        accessibilityValue={{ text: `${ordinal(day)} of the month` }}
        onPress={() => setOpen(true)}
        className="min-h-12 flex-row items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4"
      >
        <View className="shrink">
          <Text className="text-foreground">Create drafts on</Text>
          <Text className="text-sm text-muted">Nothing is sent automatically.</Text>
        </View>
        <Text className="font-medium text-foreground">{ordinal(day)} of the month</Text>
      </Pressable>
      {/* Mounted closed: HeroUI's sheet only slides up when isOpen changes to true. */}
      <BottomSheet isOpen={open} onOpenChange={setOpen}>
        <BottomSheet.Portal>
          <BottomSheet.Overlay />
          <BottomSheet.Content>
            <View className="gap-2 pb-6">
              <BottomSheet.Title>Create drafts on</BottomSheet.Title>
              <ScrollView style={{ maxHeight: 360 }}>
                {DRAFT_DAYS.map((option) => (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityLabel={`${ordinal(option)} of the month`}
                    accessibilityState={{ checked: option === day }}
                    onPress={() => {
                      onChange(option);
                      setOpen(false);
                    }}
                    className="min-h-11 justify-center px-2"
                  >
                    <Text
                      className={
                        option === day ? "font-semibold text-foreground" : "text-foreground"
                      }
                    >
                      {ordinal(option)} of the month
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </BottomSheet.Content>
        </BottomSheet.Portal>
      </BottomSheet>
    </>
  );
}

function Intro({ children }: { children: ReactNode }) {
  return <Text className="text-muted">{children}</Text>;
}

/**
 * First sign-in for a new account, as on desktop: who they see, details for
 * invoices, how they bill. The gate closes this screen once the settings are saved.
 */
export function Onboarding() {
  const store = usePracticeStore();
  const writer = usePracticeWriter();
  const { profile, settings } = usePracticeData();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [term, setTerm] = useState<PersonTerm>(resolvedPersonTerm(settings));
  // The practice's own words while Other is picked; kept when switching away and back.
  const [custom, setCustom] = useState<CustomPersonTermInput | null>(settings.customPersonTerm);
  const [lastCustom, setLastCustom] = useState<CustomPersonTermInput>(
    settings.customPersonTerm ?? { singular: "", plural: "" },
  );
  const [customErrors, setCustomErrors] = useState<CustomPersonTermErrors | null>(null);
  const [groups, setGroups] = useState<readonly PatientFieldGroup[]>(
    settings.patientFieldGroups ?? DEFAULT_FIELD_GROUPS,
  );
  const [fields, setFields] = useState<ProfileFields>(() => ({
    fullName: profile.fullName,
    title: profile.title,
    clinicName: profile.clinicName,
    address: profile.address,
    phone: profile.phone,
  }));
  const [showErrors, setShowErrors] = useState(false);
  // A new practice starts as a clinic does: billed to the person or a funder.
  const [payers, setPayers] = useState<readonly BillingPayer[]>(["patient", "funder"]);
  const [frequency, setFrequency] = useState<InvoiceFrequency>(settings.invoiceFrequency);
  const [draftDay, setDraftDay] = useState(settings.draftDay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const words = choiceWords(term, custom);
  const problems = new Map(
    profileErrors(fields).map((problem) => [problem.field, problem.message]),
  );

  function toggleGroup(group: PatientFieldGroup, on: boolean) {
    setGroups((current) =>
      patientFieldGroupSchema.options.filter((option) =>
        option === group ? on : current.includes(option),
      ),
    );
  }

  function chooseTerm(next: PersonTerm | "other") {
    setCustomErrors(null);
    if (next === "other") {
      setCustom(custom ?? lastCustom);
      return;
    }
    if (custom !== null) setLastCustom(custom);
    setCustom(null);
    setTerm(next);
  }

  function continueFromWords() {
    if (custom !== null) {
      const checked = checkCustomPersonTerm(custom);
      if (!checked.ok) {
        setCustomErrors(checked);
        return;
      }
      setCustom(checked.value);
    }
    go(2);
  }

  function go(next: number) {
    setError(null);
    setStep(next);
  }

  function updateField(key: ProfileFieldKey, change: Partial<ProfileFields[ProfileFieldKey]>) {
    setFields((current) => ({ ...current, [key]: { ...current[key], ...change } }));
  }

  async function saveProfileStep() {
    const changed = PROFILE_FIELD_KEYS.some(
      (key) =>
        fields[key].value.trim() !== profile[key].value ||
        fields[key].showOnInvoice !== profile[key].showOnInvoice,
    );
    if (!changed) {
      go(3);
      return;
    }
    const [problem] = problems.values();
    if (problem) {
      setShowErrors(true);
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await writer.saveProfile(fields);
      setStep(3);
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold personal details.
      setError(userMessage(caught) ?? "Your details couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    if (payers.length === 0) {
      setError("Choose at least one payer.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await store.completeOnboarding({
        personTerm: term,
        customPersonTerm: custom,
        patientFieldGroups: groups,
        billingPayers: payers,
        invoiceFrequency: frequency,
        draftDay,
      });
      // The gate closes this screen as soon as the saved settings show.
      toast.show("You're all set");
    } catch (caught) {
      setError(userMessage(caught) ?? "Your setup couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const bars = <Progress step={step} />;

  if (step === 1) {
    return (
      <ScreenLayout
        eyebrow={bars}
        title="Who do you see?"
        footer={
          <Button className="min-h-11" onPress={continueFromWords}>
            Continue
          </Button>
        }
      >
        <Intro>
          Pick what you call the people you see and the details you keep. You can change these, and
          add your own fields, later in Settings.
        </Intro>
        <View className="gap-2">
          <GroupLabel>People are called</GroupLabel>
          <ListCard label="People are called" role="radiogroup">
            {personTermSchema.options.map((option, index) => (
              <ChoiceRow
                key={option}
                first={index === 0}
                label={personWords(option).Plural}
                selected={custom === null && option === term}
                onPress={() => chooseTerm(option)}
              />
            ))}
            <ChoiceRow
              label="Other"
              caption="Type your own word"
              selected={custom !== null}
              onPress={() => chooseTerm("other")}
            />
          </ListCard>
          {custom !== null ? (
            <View className="pt-3">
              <CustomPersonTermFields
                value={custom}
                errors={customErrors}
                autoFocus={custom.singular === ""}
                onChange={(next) => {
                  setCustomErrors(null);
                  setCustom(next);
                }}
              />
            </View>
          ) : null}
        </View>
        <View className="gap-2">
          <GroupLabel>{`Fields on each ${words.singular}`}</GroupLabel>
          <ListCard label={`Fields on each ${words.singular}`}>
            {PATIENT_FIELD_CHOICES.map(({ group, label }, index) => (
              <SwitchRow
                key={group}
                first={index === 0}
                label={label}
                on={groups.includes(group)}
                onChange={(on) => toggleGroup(group, on)}
              />
            ))}
          </ListCard>
        </View>
      </ScreenLayout>
    );
  }

  if (step === 2) {
    return (
      <ScreenLayout
        back
        backLabel="Back to who you see"
        onBack={() => go(1)}
        eyebrow={bars}
        title="Tell us about your practice"
        footer={
          <PendingButton
            className="min-h-11 w-full"
            pending={saving}
            pendingLabel="Saving…"
            label="Continue"
            onPress={() => void saveProfileStep()}
          />
        }
      >
        <Intro>
          This goes on your invoices. Fields shown on invoices are required before you can send one.
        </Intro>
        <ProfileFieldInputs
          fields={fields}
          invalid={new Set(showErrors ? problems.keys() : [])}
          onChange={updateField}
        />
        {error ? (
          <Text accessibilityRole="alert" className="text-sm text-danger">
            {error}
          </Text>
        ) : null}
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout
      back
      backLabel="Back to your details"
      onBack={() => go(2)}
      eyebrow={bars}
      title="How do you bill?"
      footer={
        <PendingButton
          className="min-h-11 w-full"
          pending={saving}
          pendingLabel="Finishing…"
          label="Finish setup"
          onPress={() => void finish()}
        />
      }
    >
      <Intro>
        We set these as defaults. Each {words.singular} can have their own payer and funding.
      </Intro>
      <View className="gap-2">
        <Text className="text-sm text-muted">Who usually pays?</Text>
        <View
          accessibilityRole="group"
          accessibilityLabel="Who usually pays?"
          className="overflow-hidden rounded-2xl border border-border bg-surface"
        >
          {PAYERS.map((payer, index) => {
            const toggle = () => {
              setError(null);
              setPayers((current) =>
                current.includes(payer)
                  ? current.filter((item) => item !== payer)
                  : PAYERS.filter((item) => item === payer || current.includes(item)),
              );
            };
            return (
              <PayerRow
                key={payer}
                label={payerLabel(payer, custom ?? term)}
                checked={payers.includes(payer)}
                last={index === PAYERS.length - 1}
                onToggle={toggle}
              />
            );
          })}
        </View>
      </View>
      <View className="gap-2">
        <Text className="text-sm text-muted">How often?</Text>
        <Segmented value={frequency} onChange={setFrequency} />
      </View>
      {frequency === "monthly" ? <DraftDay day={draftDay} onChange={setDraftDay} /> : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-danger">
          {error}
        </Text>
      ) : null}
    </ScreenLayout>
  );
}
