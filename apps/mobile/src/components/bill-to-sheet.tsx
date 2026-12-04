import {
  billToOptions,
  type FundingType,
  type InvoiceBillTo,
  type Patient,
  type PatientFunding,
} from "@kineo/shared";
import { BottomSheet, Button } from "heroui-native";
import { useToast } from "./toast";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { usePracticeWriter } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { userMessage } from "@/utils/user-message";
import { FundingChip } from "./funding-chip";
import { Text } from "./text";

const CHANGE_FAILED = "That change couldn't be saved. Try again.";

/** A radio circle: ringed, with a dot when chosen. */
function Radio({ selected }: { selected: boolean }) {
  const colors = useThemeColors();
  return (
    <Svg
      width={18}
      height={18}
      viewBox="0 0 18 18"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Circle cx={9} cy={9} r={8} stroke={colors.primaryStrong} strokeWidth={1.5} />
      {selected ? <Circle cx={9} cy={9} r={4.5} fill={colors.primaryStrong} /> : null}
    </Svg>
  );
}

/**
 * The sheet that changes who a draft invoice is billed to: one row for each of the
 * patient's current fundings, then the patient themselves (self-pay). Tapping a row
 * picks it; Done changes the invoice and closes the sheet.
 */
export function BillToSheet({
  isOpen,
  onOpenChange,
  invoiceId,
  patient,
  current,
  fundings,
  types,
  today,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string;
  patient: Pick<Patient, "id" | "fullName">;
  current: InvoiceBillTo;
  fundings: readonly PatientFunding[];
  types: readonly FundingType[];
  /** Today's date, YYYY-MM-DD. */
  today: string;
}) {
  const writer = usePracticeWriter();
  const { toast } = useToast();
  const colors = useThemeColors();
  const options = billToOptions({ patient, fundings, types, today, current });
  // The row picked but not yet saved; null until a row is tapped.
  const [picked, setPicked] = useState<string | null>(null);
  const chosenKey = picked ?? options.find((option) => option.selected)?.key ?? null;

  function openChange(open: boolean) {
    if (!open) setPicked(null);
    onOpenChange(open);
  }

  async function done() {
    const option = options.find((candidate) => candidate.key === chosenKey);
    openChange(false);
    if (!option || option.selected) return;
    try {
      await writer.setBillTo(
        invoiceId,
        option.key === "patient"
          ? { kind: "patient" }
          : { kind: "funding", patientFundingId: option.key },
      );
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({ variant: "danger", label: userMessage(caught) ?? CHANGE_FAILED });
    }
  }

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={openChange}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content>
          <View className="gap-4 pb-6">
            <BottomSheet.Title>Who should this invoice go to?</BottomSheet.Title>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Bill to"
              className="overflow-hidden rounded-lg border border-border"
            >
              {options.map((option, index) => {
                const chosen = option.key === chosenKey;
                const selfPay = option.key === "patient";
                // Self-pay is named by who pays (the patient); a funding by its type.
                const title = selfPay && option.detail !== "" ? option.detail : option.title;
                const detail = selfPay ? "" : option.detail;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="radio"
                    accessibilityLabel={
                      option.detail === "" ? option.title : `${option.title}, ${option.detail}`
                    }
                    accessibilityState={{ checked: chosen }}
                    onPress={() => setPicked(option.key)}
                    className={`min-h-14 flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${index > 0 ? "border-t border-separator" : ""}`}
                    style={chosen ? { backgroundColor: colors.tint } : undefined}
                  >
                    <Radio selected={chosen} />
                    <View className="flex-1 gap-0.5">
                      <Text className="font-medium text-foreground">{title}</Text>
                      {detail === "" ? null : (
                        <Text className="text-xs text-muted tabular-nums">{detail}</Text>
                      )}
                    </View>
                    <FundingChip
                      variant={selfPay ? "selfPay" : "funding"}
                      label={selfPay ? "Self-pay" : "Funder"}
                    />
                  </Pressable>
                );
              })}
            </View>
            <Button className="min-h-12 w-full" onPress={() => void done()}>
              Done
            </Button>
          </View>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
