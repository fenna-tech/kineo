import {
  PROFILE_FIELD_KEYS,
  PROFILE_FIELD_LABELS,
  profileErrors,
  profileFieldHint,
  type ProfileFieldKey,
  type ProfileFields,
} from "@kineo/shared";
import { Switch } from "heroui-native";
import { useState } from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { ListCard, rowBorder } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { FormSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { useToast } from "@/components/toast";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { userMessage } from "@/utils/user-message";

/** What helps typing each detail: capitals for names, the phone pad for the phone. */
const INPUT_PROPS: Record<ProfileFieldKey, TextInputProps> = {
  fullName: { autoCapitalize: "words", autoCorrect: false, textContentType: "name" },
  title: { autoCapitalize: "sentences" },
  clinicName: { autoCapitalize: "words", textContentType: "organizationName" },
  address: { autoCapitalize: "words", textContentType: "fullStreetAddress" },
  phone: { keyboardType: "phone-pad", textContentType: "telephoneNumber" },
};

/** What an empty field asks for ("Add a phone number"); red when it's shown on invoices. */
const EMPTY_PROMPTS: Record<ProfileFieldKey, string> = {
  fullName: "Add your full name",
  title: "Add a title or certification",
  clinicName: "Add a clinic name",
  address: "Add an address",
  phone: "Add a phone number",
};

function pickFields(profile: ProfileFields): ProfileFields {
  return {
    fullName: profile.fullName,
    title: profile.title,
    clinicName: profile.clinicName,
    address: profile.address,
    phone: profile.phone,
  };
}

/** Your profile: five details, each with whether it appears on invoices. */
function ProfileScreen() {
  const writer = usePracticeWriter();
  const { profile } = usePracticeData();
  const { toast } = useToast();
  const [fields, setFields] = useState<ProfileFields>(() => pickFields(profile));
  const [saving, setSaving] = useState(false);
  // Errors appear after the first save attempt, then update as you type.
  const [showErrors, setShowErrors] = useState(false);

  const errors = new Map(profileErrors(fields).map((error) => [error.field, error.message]));

  function update(key: ProfileFieldKey, change: Partial<ProfileFields[ProfileFieldKey]>) {
    setFields((current) => ({ ...current, [key]: { ...current[key], ...change } }));
  }

  async function save() {
    if (errors.size > 0) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const saved = await writer.saveProfile(fields);
      setFields(pickFields(saved));
      setShowErrors(false);
      toast.show("Profile saved");
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold personal details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "Your profile couldn't be saved. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      backText="Settings"
      title="Your profile"
      subtitle="Fields shown on invoices are required."
      footer={
        <PendingButton
          pending={saving}
          pendingLabel="Saving…"
          label="Save profile"
          className="min-h-12 w-full"
          onPress={() => void save()}
        />
      }
    >
      <ListCard label="Your details">
        {PROFILE_FIELD_KEYS.map((key, index) => (
          <ProfileRow
            key={key}
            field={key}
            first={index === 0}
            value={fields[key].value}
            shown={fields[key].showOnInvoice}
            invalid={showErrors && errors.has(key)}
            onChange={(change) => update(key, change)}
          />
        ))}
      </ListCard>
    </Screen>
  );
}

/**
 * One detail (Figma "M / Your profile"): its label with the On invoice switch, then the
 * value, typed in place. An empty field that's shown on invoices asks for it in red.
 */
function ProfileRow({
  field,
  first,
  value,
  shown,
  invalid,
  onChange,
}: {
  field: ProfileFieldKey;
  first: boolean;
  value: string;
  shown: boolean;
  invalid: boolean;
  onChange: (change: Partial<ProfileFields[ProfileFieldKey]>) => void;
}) {
  const colors = useThemeColors();
  const label = PROFILE_FIELD_LABELS[field];
  return (
    <View className={`gap-1 px-4 py-2.5 ${rowBorder(first)}`}>
      <View className="flex-row items-center">
        <Text className="flex-1 text-xs text-muted">{label}</Text>
        {/* The label and switch together are the target; the switch only shows the state. */}
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={`Show ${label.toLowerCase()} on invoices`}
          accessibilityState={{ checked: shown }}
          onPress={() => onChange({ showOnInvoice: !shown })}
          className="-my-2 min-h-11 flex-row items-center gap-1.5"
        >
          <Text className="text-xs text-muted">On invoice</Text>
          <Switch
            isSelected={shown}
            onSelectedChange={(showOnInvoice) => onChange({ showOnInvoice })}
            // HeroUI Native draws the off track from --default, too faint on a card.
            animation={{
              backgroundColor: { value: [colors.controlTrack, colors.primaryStrong] },
            }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>
      </View>
      <TextInput
        value={value}
        onChangeText={(next) => onChange({ value: next })}
        placeholder={EMPTY_PROMPTS[field]}
        placeholderTextColor={shown ? colors.error : colors.placeholder}
        autoComplete="off"
        accessibilityLabel={label}
        accessibilityHint={shown ? "Shown on invoices, so it's required" : undefined}
        className="min-h-11 p-0 font-normal text-sm text-foreground"
        {...INPUT_PROPS[field]}
      />
      {invalid ? (
        <Text accessibilityRole="alert" className="text-xs text-danger">
          {profileFieldHint(field)}
        </Text>
      ) : null}
    </View>
  );
}

/** Profile, behind a skeleton in its shape until the practice has been read. */
export function Profile() {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <FormSkeleton title="Your profile" backText="Settings" showBlocks={showBlocks} />
      )}
    >
      <ProfileScreen />
    </PracticeGate>
  );
}
