import {
  MAX_CUSTOM_PERSON_WORD_LENGTH,
  typedCustomPersonTerm,
  type CustomPersonTermInput,
} from "@kineo/shared";
import { Description, FieldError, Input, Label, TextField } from "heroui-native";
import { View } from "react-native";

export interface CustomPersonTermErrors {
  readonly singular: string | null;
  readonly plural: string | null;
}

/**
 * The two boxes shown when a practice picks Other for what people are called: the word
 * for one person and for more than one. The plural follows the singular until changed.
 */
export function CustomPersonTermFields({
  value,
  errors,
  onChange,
  autoFocus = false,
}: {
  value: CustomPersonTermInput;
  errors: CustomPersonTermErrors | null;
  onChange: (next: CustomPersonTermInput) => void;
  autoFocus?: boolean;
}) {
  const singularError = errors?.singular ?? null;
  const pluralError = errors?.plural ?? null;
  return (
    <View className="gap-5">
      <TextField isInvalid={singularError !== null}>
        <Label>For one person</Label>
        <Input
          value={value.singular}
          onChangeText={(singular) => onChange(typedCustomPersonTerm(value, { singular }))}
          placeholder="member"
          autoCapitalize="none"
          autoComplete="off"
          autoFocus={autoFocus}
          maxLength={MAX_CUSTOM_PERSON_WORD_LENGTH}
          accessibilityLabel="Word for one person"
        />
        <FieldError>{singularError}</FieldError>
      </TextField>
      <TextField isInvalid={pluralError !== null}>
        <Label>For more than one</Label>
        <Input
          value={value.plural}
          onChangeText={(plural) => onChange(typedCustomPersonTerm(value, { plural }))}
          placeholder="members"
          autoCapitalize="none"
          autoComplete="off"
          maxLength={MAX_CUSTOM_PERSON_WORD_LENGTH}
          accessibilityLabel="Word for more than one"
        />
        {pluralError === null ? (
          <Description>Filled in for you. Change it if it reads wrong.</Description>
        ) : null}
        <FieldError>{pluralError}</FieldError>
      </TextField>
    </View>
  );
}
