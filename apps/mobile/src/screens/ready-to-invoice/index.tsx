import {
  countLabel,
  defaultBillTo,
  formatCad,
  formatDayMonth,
  lineTotalCents,
  personWords,
  readyPatients,
  resolvedPersonTerm,
  uninvoicedVisitsFor,
} from "@kineo/shared";
import { Card } from "heroui-native";
import { useMemo } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FundingChip } from "@/components/funding-chip";
import { openNewInvoice } from "@/components/open-invoice";
import { Screen } from "@/components/screen";
import { FormSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { PracticeGate, usePracticeData } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";

/** The chevron at the end of a row that opens something. */
function Chevron() {
  const colors = useThemeColors();
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path
        d="M9 6l6 6-6 6"
        stroke={colors.mutedText}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Ready to invoice: the patients with visits not on an invoice yet, the one waiting
 * longest first, each with the visits' dates, who they bill and what the visits' items
 * add up to. Picking one opens their New invoice step.
 */
function ReadyToInvoiceScreen({ today = new Date() }: { today?: Date }) {
  const { patients, visits, visitItems, patientFundings, fundingTypes, settings } =
    usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const todayDate = localDate(today);

  const rows = useMemo(
    () =>
      readyPatients(patients, visits).map(({ patient, visitCount }) => {
        const ready = uninvoicedVisitsFor(visits, patient.id);
        const ids = new Set(ready.map((visit) => visit.id));
        const dates = ready.map((visit) => visit.visitDate).toSorted();
        const first = dates[0];
        const last = dates[dates.length - 1];
        const amountCents = visitItems
          .filter((item) => ids.has(item.visitId))
          .reduce((sum, item) => sum + lineTotalCents(item), 0);
        const billTo = defaultBillTo({
          patient,
          fundings: patientFundings,
          types: fundingTypes,
          today: todayDate,
        });
        return {
          patient,
          count: countLabel(visitCount, "visit"),
          visitCount,
          amount: amountCents > 0 ? formatCad(amountCents) : null,
          billTo: billTo.kind === "funding" ? billTo.fundingName : null,
          dates:
            first === undefined || last === undefined
              ? ""
              : first === last
                ? formatDayMonth(first, todayDate)
                : `${formatDayMonth(first, todayDate)} – ${formatDayMonth(last, todayDate)}`,
        };
      }),
    [patients, visits, visitItems, patientFundings, fundingTypes, todayDate],
  );
  const totalVisits = rows.reduce((sum, row) => sum + row.visitCount, 0);
  const subtitle =
    rows.length === 0
      ? null
      : `${countLabel(totalVisits, "visit")} from ${countLabel(rows.length, words.singular, words.plural)}`;

  return (
    <Screen back title="Ready to invoice" subtitle={subtitle}>
      {rows.length === 0 ? (
        <Card className="items-center px-6 py-10">
          <Text className="font-medium text-foreground">You're all caught up</Text>
          <Text className="text-center text-sm text-muted">Every visit is on an invoice.</Text>
        </Card>
      ) : (
        <Card accessibilityLabel={`${words.Plural} ready to invoice`} className="p-0">
          {rows.map((row, index) => (
            <Pressable
              key={row.patient.id}
              accessibilityRole="button"
              accessibilityLabel={[
                row.patient.fullName,
                row.count,
                row.dates,
                row.billTo ?? "Self-pay",
                row.amount,
              ]
                .filter((part) => part !== null && part !== "")
                .join(", ")}
              onPress={() => openNewInvoice(row.patient.id)}
              className={`flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${index > 0 ? "border-t border-separator" : ""}`}
            >
              <View className="flex-1 gap-1">
                <Text className="font-medium text-foreground">{row.patient.fullName}</Text>
                <Text className="text-xs text-muted tabular-nums">
                  {row.dates === "" ? row.count : `${row.count} · ${row.dates}`}
                </Text>
                <View className="pt-0.5">
                  {row.billTo === null ? (
                    <FundingChip variant="selfPay" label="Self-pay" />
                  ) : (
                    <FundingChip variant="funding" label={row.billTo} />
                  )}
                </View>
              </View>
              {row.amount === null ? null : (
                <Text className="font-medium text-foreground tabular-nums">{row.amount}</Text>
              )}
              <Chevron />
            </Pressable>
          ))}
        </Card>
      )}
    </Screen>
  );
}

/** Ready to invoice, behind a skeleton until the practice has been read. */
export function ReadyToInvoice({ today }: { today?: Date } = {}) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => <FormSkeleton title="Ready to invoice" showBlocks={showBlocks} />}
    >
      <ReadyToInvoiceScreen {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
