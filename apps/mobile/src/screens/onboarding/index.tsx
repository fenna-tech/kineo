import {
  MAX_DRAFT_DAY,
  MIN_DRAFT_DAY,
  PRACTICE_PROFILES,
  PRACTICE_TYPES,
  PROFILE_FIELD_KEYS,
  personWords,
  profileErrors,
  type BillingPayer,
  type InvoiceFrequency,
  type PracticeType,
  type ProfileFieldKey,
  type ProfileFields,
} from "@kineo/shared";
import { BottomSheet, Button, Checkbox } from "heroui-native";
import { useToast } from "@/components/toast";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PendingButton } from "@/components/pending-button";
import { ProfileFieldInputs } from "@/components/profile-fields";
import { ScreenLayout } from "@/components/screen";
import { Text } from "@/components/text";
import { usePracticeData, usePracticeStore, usePracticeWriter } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { userMessage } from "@/utils/user-message";
import {
  FREQUENCIES,
  FREQUENCY_LABELS,
  PAYERS,
  ordinal,
  payerLabel,
  typeChanges,
  typeSummary,
} from "./copy";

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

/** A small icon per practice type, drawn in the theme's colour. */
function TypeIcon({ type }: { type: PracticeType }) {
  const colors = useThemeColors();
  const paths: Record<PracticeType, string> = {
    physio: "M3 12h4l2-6 4 12 2-6h6",
    care_home: "M5 21V4h14v17M3 21h18M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4",
    support_worker: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  };
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d={paths[type]}
        stroke={colors.textOnTint}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function CheckMark({ color }: { color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke={color}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** One kind of practice: icon tile, title, summary and a radio mark. */
function TypeRow({
  type,
  selected,
  onSelect,
}: {
  type: PracticeType;
  selected: boolean;
  onSelect: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={PRACTICE_PROFILES[type].label}
      accessibilityHint={typeSummary(type)}
      accessibilityState={{ checked: selected }}
      onPress={onSelect}
      className={`min-h-11 flex-row items-center gap-3 rounded-2xl border p-4 ${
        selected ? "border-accent bg-accent-soft" : "border-border bg-surface"
      }`}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="size-10 items-center justify-center rounded-[10px] bg-default"
      >
        <TypeIcon type={type} />
      </View>
      <View className="shrink flex-1 gap-0.5">
        <Text className="font-semibold text-foreground">{PRACTICE_PROFILES[type].label}</Text>
        <Text className="text-sm text-muted">{typeSummary(type)}</Text>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className={`size-6 items-center justify-center rounded-full border-2 ${
          selected ? "border-accent bg-accent" : "border-border bg-surface"
        }`}
      >
        {selected ? <CheckMark color={colors.onPrimary} /> : null}
      </View>
    </Pressable>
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
      {open ? (
        <BottomSheet isOpen onOpenChange={(next) => setOpen(next)}>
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
      ) : null}
    </>
  );
}

function Intro({ children }: { children: ReactNode }) {
  return <Text className="text-muted">{children}</Text>;
}

/**
 * First sign-in for a new account, as on desktop: kind of practice, details for
 * invoices, how they bill. The gate closes this screen once the settings are saved.
 */
export function Onboarding() {
  const store = usePracticeStore();
  const writer = usePracticeWriter();
  const { profile, settings } = usePracticeData();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [practiceType, setPracticeType] = useState<PracticeType>(
    PRACTICE_TYPES.includes(settings.practiceType) ? settings.practiceType : "physio",
  );
  const [fields, setFields] = useState<ProfileFields>(() => ({
    fullName: profile.fullName,
    title: profile.title,
    clinicName: profile.clinicName,
    address: profile.address,
    phone: profile.phone,
  }));
  const [showErrors, setShowErrors] = useState(false);
  const [payers, setPayers] = useState<readonly BillingPayer[]>(
    PRACTICE_PROFILES[practiceType].billingPayers,
  );
  const [frequency, setFrequency] = useState<InvoiceFrequency>(
    PRACTICE_PROFILES[practiceType].invoiceFrequency,
  );
  const [draftDay, setDraftDay] = useState(settings.draftDay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const profileInfo = PRACTICE_PROFILES[practiceType];
  const term = profileInfo.personTerm;
  const problems = new Map(
    profileErrors(fields).map((problem) => [problem.field, problem.message]),
  );

  function choosePracticeType(next: PracticeType) {
    setPracticeType(next);
    // The payer and invoice defaults follow the kind of practice until step 3 is changed.
    setPayers(PRACTICE_PROFILES[next].billingPayers);
    setFrequency(PRACTICE_PROFILES[next].invoiceFrequency);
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
      setError("Choose at least one payer, or go back and pick a different kind of practice.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await store.completeOnboarding({
        practiceType,
        personTerm: null,
        patientFieldGroups: null,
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
        title="What kind of practice is this?"
        footer={
          <Button className="min-h-11" onPress={() => go(2)}>
            Continue
          </Button>
        }
      >
        <Intro>We'll use the right words, fields and invoice setup.</Intro>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Kind of practice"
          className="gap-3"
        >
          {PRACTICE_TYPES.map((type) => (
            <TypeRow
              key={type}
              type={type}
              selected={type === practiceType}
              onSelect={() => choosePracticeType(type)}
            />
          ))}
        </View>
        <View className="gap-1 rounded-xl bg-default px-4 py-3">
          <Text className="text-sm text-muted">For a {profileInfo.label.toLowerCase()}</Text>
          <Text className="text-foreground">{typeChanges(practiceType)}</Text>
        </View>
      </ScreenLayout>
    );
  }

  if (step === 2) {
    return (
      <ScreenLayout
        back
        backLabel="Back to kind of practice"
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
        We set these as defaults. Each {personWords(term).singular} can have their own payer and
        funding.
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
                label={payerLabel(payer, term)}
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
