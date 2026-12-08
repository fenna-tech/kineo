import { Description, Input, Label, TextField } from "@heroui/react";
import {
  MAX_CUSTOM_PERSON_WORD_LENGTH,
  typedCustomPersonTerm,
  type CustomPersonTermInput,
} from "@kineo/shared";
import { Problem } from "./FundingDialog";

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
  return (
    <div className="grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1">
      <TextField
        value={value.singular}
        onChange={(singular) => onChange(typedCustomPersonTerm(value, { singular }))}
        isInvalid={(errors?.singular ?? null) !== null}
        maxLength={MAX_CUSTOM_PERSON_WORD_LENGTH}
        autoFocus={autoFocus}
      >
        <Label>For one person</Label>
        <Input className="h-10" autoComplete="off" placeholder="member" />
        <Problem message={errors?.singular ?? null} />
      </TextField>
      <TextField
        value={value.plural}
        onChange={(plural) => onChange(typedCustomPersonTerm(value, { plural }))}
        isInvalid={(errors?.plural ?? null) !== null}
        maxLength={MAX_CUSTOM_PERSON_WORD_LENGTH}
      >
        <Label>For more than one</Label>
        <Input className="h-10" autoComplete="off" placeholder="members" />
        {errors?.plural ? (
          <Problem message={errors.plural} />
        ) : (
          <Description className="text-xs">
            Filled in for you. Change it if it reads wrong.
          </Description>
        )}
      </TextField>
    </div>
  );
}
