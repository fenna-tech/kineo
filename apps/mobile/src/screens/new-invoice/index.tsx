import {
  continueLabel,
  formatCad,
  formatDayMonth,
  lineTotalCents,
  formatTodayTitle,
  noteExcerpt,
  pickedVisitIds,
  uninvoicedVisitsFor,
} from "@kineo/shared";
import { router } from "expo-router";
import { Button, Card, Checkbox } from "heroui-native";
import { useToast } from "@/components/toast";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { FormSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { useThemeColors } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";
import { userMessage } from "@/utils/user-message";

/** Leaves the picker without making anything. */
function cancel(): void {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/**
 * New invoice: the patient's visits not on an invoice yet, all ticked. Nothing is
 * made until Continue, which creates the draft with the ticked visits and opens it
 * in place of this screen; Cancel leaves nothing behind.
 */
function NewInvoiceScreen({ patientId, today = new Date() }: { patientId: string; today?: Date }) {
  const writer = usePracticeWriter();
  const { patients, visits, visitItems, invoices } = usePracticeData();
  const { toast } = useToast();
  const colors = useThemeColors();
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  // The list as it stood on Continue. Creating the draft puts its visits on it, so the
  // live list empties before the draft opens; showing this instead keeps "Nothing to
  // invoice" from flashing up in between.
  const [shownWhileCreating, setShownWhileCreating] = useState<typeof visits | null>(null);

  const live = useMemo(() => uninvoicedVisitsFor(visits, patientId), [visits, patientId]);
  const offered = shownWhileCreating ?? live;
  const picked = pickedVisitIds(offered, unticked);

  // The editor reads the local database, so open the new draft once it's there.
  const created = createdId !== null && invoices.some((invoice) => invoice.id === createdId);
  const opened = useRef(false);
  useEffect(() => {
    if (!created || createdId === null || opened.current) return;
    opened.current = true;
    router.replace({ pathname: "/invoice/[id]", params: { id: createdId } });
  }, [created, createdId]);

  const patient = patients.find((candidate) => candidate.id === patientId);
  if (!patient) {
    return (
      <Screen back title="Patient not found">
        <Text className="text-muted">
          This patient isn't on this phone any more. Go back and pick someone from Patients.
        </Text>
      </Screen>
    );
  }

  const todayDate = localDate(today);

  function toggle(visitId: string) {
    setUnticked((current) => {
      const next = new Set(current);
      if (next.has(visitId)) next.delete(visitId);
      else next.add(visitId);
      return next;
    });
  }

  async function startInvoice() {
    if (!patient) return;
    setCreating(true);
    setShownWhileCreating(offered);
    try {
      const invoice = await writer.createInvoice(patient.id, picked);
      setCreatedId(invoice.id);
    } catch (caught) {
      setCreating(false);
      setShownWhileCreating(null);
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "The invoice couldn't be started. Try again.",
      });
    }
  }

  const footer = (
    <View className="gap-1">
      <PendingButton
        pending={creating}
        isDisabled={picked.length === 0}
        pendingLabel="Creating…"
        label={continueLabel(picked.length)}
        className="min-h-12 w-full"
        onPress={() => void startInvoice()}
      />
      <Button variant="ghost" className="min-h-11 w-full" isDisabled={creating} onPress={cancel}>
        Cancel
      </Button>
    </View>
  );

  return (
    <Screen
      back
      title="New invoice"
      subtitle={`For ${patient.fullName}. Pick the visits to include.`}
      footer={footer}
    >
      {offered.length === 0 ? (
        <Card className="items-center px-6 py-10">
          <Text className="font-medium text-foreground">Nothing to invoice</Text>
          <Text className="text-center text-sm text-muted">
            Every visit for {patient.fullName} is already on an invoice.
          </Text>
        </Card>
      ) : (
        <Card accessibilityLabel="Visits not invoiced" className="p-0">
          {offered.map((visit, index) => {
            const date =
              visit.visitDate === todayDate
                ? formatTodayTitle(todayDate)
                : formatDayMonth(visit.visitDate, todayDate);
            const items = visitItems.filter((item) => item.visitId === visit.id);
            // What was done, from the visit's items; the note's start when it has none.
            const detail =
              items.length > 0
                ? items
                    .map((item) =>
                      item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name,
                    )
                    .join(" · ")
                : noteExcerpt(visit.note, 60);
            const cents = items.reduce((sum, item) => sum + lineTotalCents(item), 0);
            const selected = !unticked.has(visit.id);
            return (
              // The whole row is the target; the box inside only shows the state.
              <Pressable
                key={visit.id}
                accessibilityRole="checkbox"
                accessibilityLabel={date}
                accessibilityState={{ checked: selected, disabled: creating }}
                disabled={creating}
                onPress={() => toggle(visit.id)}
                className={`min-h-16 flex-row items-center gap-3 px-4 py-3 ${index > 0 ? "border-t border-separator" : ""}`}
              >
                <Checkbox
                  isSelected={selected}
                  isDisabled={creating}
                  onSelectedChange={() => toggle(visit.id)}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                />
                <View className="flex-1 gap-0.5">
                  <Text className="font-medium text-foreground tabular-nums">{date}</Text>
                  {detail === "" ? null : (
                    <Text numberOfLines={1} className="text-xs text-muted">
                      {detail}
                    </Text>
                  )}
                </View>
                {cents > 0 ? (
                  <Text className="font-medium text-foreground tabular-nums">
                    {formatCad(cents)}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </Card>
      )}
      <View className="rounded-lg px-3 py-2.5" style={{ backgroundColor: colors.subtle }}>
        <Text className="text-xs text-muted">
          The draft and its number are made when you continue. Visits already on an invoice aren't
          shown.
        </Text>
      </View>
    </Screen>
  );
}

/** New invoice, behind a skeleton until the practice has been read. */
export function NewInvoice({ patientId, today }: { patientId: string; today?: Date }) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => <FormSkeleton title="New invoice" showBlocks={showBlocks} />}
    >
      <NewInvoiceScreen patientId={patientId} {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
