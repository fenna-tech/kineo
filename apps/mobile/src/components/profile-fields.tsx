import {
  PROFILE_FIELD_KEYS,
  PROFILE_FIELD_LABELS,
  profileFieldHint,
  type ProfileFieldKey,
  type ProfileFields,
} from "@kineo/shared";
import { FieldError, Input, Label, Switch, TextField } from "heroui-native";
import { Pressable, View, type TextInputProps } from "react-native";
import { useThemeColors } from "@/theme/theme-colors";
import { Text } from "./text";

/** What helps typing each detail: capitals for names, the phone pad for the phone. */
const INPUT_PROPS: Record<ProfileFieldKey, TextInputProps> = {
  fullName: { autoCapitalize: "words", autoCorrect: false, textContentType: "name" },
  title: { autoCapitalize: "sentences" },
  clinicName: { autoCapitalize: "words", textContentType: "organizationName" },
  address: { autoCapitalize: "words", textContentType: "fullStreetAddress" },
  phone: { keyboardType: "phone-pad", textContentType: "telephoneNumber" },
};

/**
 * The five profile details, each with its "Show on invoice" switch. Shared by Your
 * profile and onboarding. `invalid` holds the fields to mark as needing attention.
 */
export function ProfileFieldInputs({
  fields,
  invalid,
  onChange,
}: {
  fields: ProfileFields;
  invalid: ReadonlySet<ProfileFieldKey>;
  onChange: (key: ProfileFieldKey, change: Partial<ProfileFields[ProfileFieldKey]>) => void;
}) {
  const colors = useThemeColors();
  return (
    <View className="gap-5">
      {PROFILE_FIELD_KEYS.map((key) => {
        const label = PROFILE_FIELD_LABELS[key];
        const isInvalid = invalid.has(key);
        const shown = fields[key].showOnInvoice;
        return (
          <TextField key={key} isInvalid={isInvalid} isRequired={shown}>
            <View className="flex-row items-center justify-between gap-3">
              <Label>{label}</Label>
              {/* The whole row is the target; the switch inside only shows the state. */}
              <Pressable
                accessibilityRole="switch"
                accessibilityLabel={`Show ${label.toLowerCase()} on invoices`}
                accessibilityState={{ checked: shown }}
                onPress={() => onChange(key, { showOnInvoice: !shown })}
                className="min-h-11 flex-row items-center gap-3"
              >
                <Text className="text-sm text-muted">Show on invoice</Text>
                <Switch
                  isSelected={shown}
                  onSelectedChange={(showOnInvoice) => onChange(key, { showOnInvoice })}
                  // HeroUI Native draws the off track from --default, too faint on a card.
                  animation={{
                    backgroundColor: { value: [colors.controlTrack, colors.primaryStrong] },
                  }}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                />
              </Pressable>
            </View>
            <Input
              value={fields[key].value}
              onChangeText={(value) => onChange(key, { value })}
              autoComplete="off"
              accessibilityLabel={label}
              {...INPUT_PROPS[key]}
            />
            <FieldError>{isInvalid ? profileFieldHint(key) : null}</FieldError>
          </TextField>
        );
      })}
    </View>
  );
}
