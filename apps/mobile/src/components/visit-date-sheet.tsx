import { dayInputValue, readVisitDateInput, type Visit } from "@kineo/shared";
import { BottomSheet, Button, Description, FieldError, Label, TextField } from "heroui-native";
import { useToast } from "./toast";
import { useState } from "react";
import { Keyboard, View } from "react-native";
import { usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";
import { PendingButton } from "./pending-button";
import { SheetInput } from "./sheet-input";
import { useResetOnOpen } from "./use-reset-on-open";

/**
 * Change visit date, on a visit that isn't on an invoice: what can change, Visit date
 * (typed like "11 Nov 2026"), Change date and Cancel. Keep it mounted (HeroUI's sheet
 * only slides up when isOpen changes to true); each opening starts from `visit`'s date.
 */
export function VisitDateSheet({
  visit,
  isOpen,
  today,
  onClose,
}: {
  visit: Visit | null;
  isOpen: boolean;
  /** The practitioner's today, YYYY-MM-DD. */
  today: string;
  onClose: () => void;
}) {
  const writer = usePracticeWriter();
  const { toast } = useToast();
  const [text, setText] = useState(() => (visit ? dayInputValue(visit.visitDate) : ""));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useResetOnOpen(isOpen, () => {
    setText(visit ? dayInputValue(visit.visitDate) : "");
    setError(null);
  });

  function close() {
    // Closing by Cancel, a tap outside or a swipe down leaves the keyboard up otherwise.
    Keyboard.dismiss();
    onClose();
  }

  async function save() {
    if (saving || !visit) return;
    const read = readVisitDateInput(text, today);
    if (!read.ok) {
      setError(read.message);
      return;
    }
    setSaving(true);
    try {
      await writer.setVisitDate(visit.id, read.value);
      toast.show("Visit date changed");
      close();
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "That date couldn't be saved. Try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content keyboardBehavior="interactive" keyboardBlurBehavior="restore">
          <View className="gap-4 pb-6">
            <View className="gap-2">
              <BottomSheet.Title>Change visit date</BottomSheet.Title>
              <BottomSheet.Description>
                Only visits not on an invoice can change date. Dates can't be in the future.
              </BottomSheet.Description>
            </View>
            <TextField isInvalid={error !== null}>
              <Label>Visit date</Label>
              <SheetInput
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  setError(null);
                }}
                placeholder="e.g. 11 Nov 2026"
                autoCorrect={false}
                autoComplete="off"
                accessibilityLabel="Visit date"
              />
              {error === null ? <Description>Typed like 11 Nov 2026</Description> : null}
              <FieldError>{error}</FieldError>
            </TextField>
            <View className="gap-1">
              <PendingButton
                pending={saving}
                pendingLabel="Saving…"
                label="Change date"
                className="min-h-12 w-full"
                onPress={() => void save()}
              />
              <Button variant="ghost" className="min-h-11 w-full" onPress={close}>
                Cancel
              </Button>
            </View>
          </View>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
