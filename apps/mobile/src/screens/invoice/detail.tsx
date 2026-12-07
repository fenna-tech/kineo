import {
  billToSummary,
  formatCad,
  invoiceNumberLabel,
  invoiceDetailLine,
  invoiceTaxLabel,
  invoiceTotals,
  invoiceVisitDates,
  resolvedBillTo,
  type Invoice,
} from "@kineo/shared";
import { router } from "expo-router";
import { BottomSheet, Button, Card } from "heroui-native";
import { useToast } from "@/components/toast";
import { useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { openInvoicePreview } from "@/components/open-invoice";
import { PendingButton } from "@/components/pending-button";
import { Screen } from "@/components/screen";
import { StatusTag } from "@/components/status-tag";
import { Text } from "@/components/text";
import { usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { editorLines } from "@/utils/invoice-editor";
import { localDate } from "@/utils/local-date";
import { useThemeColors } from "@/theme/theme-colors";
import { userMessage } from "@/utils/user-message";

const PAYMENT_FAILED = "The payment couldn't be recorded. Try again.";
const UNDO_FAILED = "The payment couldn't be undone. Try again.";
const UNPAID_FAILED = "The invoice couldn't be marked unpaid. Try again.";
const CANCEL_FAILED = "The invoice couldn't be cancelled. Try again.";

/**
 * A sent, paid or cancelled invoice: its tag, the total, who it's for and when it was
 * sent (paid, or cancelled), its visits and tax, and View PDF to share it again. While
 * it's waiting on payment, Record payment is pinned and Cancel invoice (after a
 * confirmation sheet) lets its visits be invoiced again; the "Marked paid" toast
 * offers Undo.
 */
export function InvoiceDetail({ invoice, today }: { invoice: Invoice; today: Date }) {
  const writer = usePracticeWriter();
  const { patients, visits, lineItems, settings } = usePracticeData();
  const { toast } = useToast();
  const [recording, setRecording] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingUnpaid, setConfirmingUnpaid] = useState(false);
  const [unmarking, setUnmarking] = useState(false);

  const lines = useMemo(() => editorLines(lineItems, invoice.id), [lineItems, invoice.id]);
  const todayDate = localDate(today);
  const totals = invoiceTotals(lines, invoice);
  const number = invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
  const patient = patients.find((candidate) => candidate.id === invoice.patientId);
  const patientName = patient?.fullName ?? "Unknown patient";
  const billTo = resolvedBillTo(invoice, patient ?? null);
  const colors = useThemeColors();
  // The status now, for an Undo toast shown earlier to check it still applies.
  const status = useRef(invoice.status);
  status.current = invoice.status;

  // The sheet unmounts once the invoice isn't paid (Undo, or another device). Close it
  // too, or it would mount already open when the invoice is paid again, and never slide up.
  if (invoice.status !== "paid" && confirmingUnpaid) setConfirmingUnpaid(false);
  // Likewise once it's no longer waiting on payment (cancelled here, or paid elsewhere).
  if (invoice.status !== "sent" && confirmingCancel) setConfirmingCancel(false);

  async function recordPayment() {
    setRecording(true);
    try {
      await writer.recordPayment(invoice.id);
      // Undo moves it back to sent (unpaid), unless it has changed since.
      // Stays until used or swiped away: it may be the only way back (design brief).
      toast.show({
        label: "Marked paid",
        duration: "persistent",
        actionLabel: "Undo",
        isStale: () => status.current !== "paid",
        onActionPress: ({ hide }) => {
          hide();
          writer.undoPayment(invoice.id).catch((caught: unknown) => {
            toast.show({ variant: "danger", label: userMessage(caught) ?? UNDO_FAILED });
          });
        },
      });
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({ variant: "danger", label: userMessage(caught) ?? PAYMENT_FAILED });
    } finally {
      setRecording(false);
    }
  }

  async function markUnpaid() {
    setUnmarking(true);
    try {
      await writer.undoPayment(invoice.id);
      setConfirmingUnpaid(false);
      // Undo records the payment again (unless it has changed since); it stays until used
      // or swiped away.
      toast.show({
        label: "Marked unpaid",
        duration: "persistent",
        actionLabel: "Undo",
        isStale: () => status.current !== "sent",
        onActionPress: ({ hide }) => {
          hide();
          writer.recordPayment(invoice.id).catch((caught: unknown) => {
            toast.show({ variant: "danger", label: userMessage(caught) ?? PAYMENT_FAILED });
          });
        },
      });
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({ variant: "danger", label: userMessage(caught) ?? UNPAID_FAILED });
    } finally {
      setUnmarking(false);
    }
  }

  async function cancelInvoice() {
    setCancelling(true);
    try {
      await writer.cancelInvoice(invoice.id);
      setConfirmingCancel(false);
      toast.show({ label: "Invoice cancelled" });
    } catch (caught) {
      toast.show({ variant: "danger", label: userMessage(caught) ?? CANCEL_FAILED });
    } finally {
      setCancelling(false);
    }
  }

  // The number is the heading, so the line under the amount leaves it out.
  const detailLine = invoiceDetailLine(number, patientName, invoice, todayDate).replace(
    `${number} · `,
    "",
  );
  // The record of who it went to: the funding and its recipient, or the patient (self-pay).
  const billToValue =
    billTo.kind === "funding"
      ? [billTo.fundingName, billTo.name]
          .map((part) => part.trim())
          .filter((part) => part !== "")
          .join(" · ")
      : `${billTo.name} · Self-pay`;
  // "Bill for Riley Example · Billing number 4821", as on desktop.
  const billFor = billToSummary(billTo, patientName);

  const footer =
    invoice.status === "sent" ? (
      <View className="gap-1">
        <PendingButton
          pending={recording}
          pendingLabel="Saving…"
          label="Record payment"
          className="min-h-12 w-full"
          onPress={() => void recordPayment()}
        />
        <Button
          variant="ghost"
          className="min-h-11 w-full"
          onPress={() => setConfirmingCancel(true)}
        >
          Cancel invoice
        </Button>
      </View>
    ) : invoice.status === "paid" ? (
      <Button variant="ghost" className="min-h-11 w-full" onPress={() => setConfirmingUnpaid(true)}>
        Mark as unpaid
      </Button>
    ) : null;

  return (
    <Screen back title={number} footer={footer}>
      <Card accessibilityLabel="Amount" className="-mt-2 gap-2 p-4">
        <StatusTag status={invoice.status} />
        <Text
          accessibilityLabel={`Total ${formatCad(totals.totalCents)}`}
          className="font-semibold text-[32px] leading-10 text-foreground tabular-nums"
        >
          {formatCad(totals.totalCents)}
        </Text>
        <Text className="text-sm text-muted">{detailLine}</Text>
      </Card>
      <View className="gap-2">
        <Card accessibilityLabel="Bill to details" className="p-0">
          <DetailRow first label="Bill to" value={billToValue} />
          {billFor === "" ? null : <DetailRow label="Details" value={billFor} />}
          {patient ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={patientName}
              onPress={() =>
                router.navigate({ pathname: "/patient/[id]", params: { id: patient.id } })
              }
              className="min-h-12 flex-row items-center justify-between gap-4 border-t border-separator px-4 py-2.5 active:opacity-70"
            >
              <Text className="text-muted">Patient</Text>
              <Text className="shrink text-right font-medium text-link">{patientName}</Text>
            </Pressable>
          ) : null}
          <DetailRow label="Visits" value={invoiceVisitDates(visits, invoice, todayDate)} />
          <DetailRow label="Tax" value={invoiceTaxLabel(invoice, totals.taxCents)} />
        </Card>
        <View className="flex-row items-start gap-2 px-1">
          <Svg
            width={14}
            height={14}
            viewBox="0 0 16 16"
            fill="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{ marginTop: 1 }}
          >
            <Rect
              x={3}
              y={7}
              width={10}
              height={7}
              rx={1.5}
              stroke={colors.mutedText}
              strokeWidth={1.5}
            />
            <Path d="M5 7V5a3 3 0 0 1 6 0v2" stroke={colors.mutedText} strokeWidth={1.5} />
          </Svg>
          <Text className="shrink text-xs text-muted">
            {billTo.kind === "funding"
              ? "Locked once sent. Later changes to the funding don't alter this invoice."
              : "Locked once sent."}
          </Text>
        </View>
      </View>
      <Card className="p-0">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View PDF"
          onPress={() => openInvoicePreview(invoice.id)}
          className="min-h-12 flex-row items-center gap-3 px-4 active:opacity-70"
        >
          <Svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Path
              d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"
              stroke={colors.text}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
            <Path
              d="M14 3v5h5M9 13h6M9 17h6"
              stroke={colors.text}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
          <Text className="flex-1 text-foreground">View PDF</Text>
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
        </Pressable>
      </Card>
      {/* Mounted closed: HeroUI's sheet only slides up when isOpen changes to true. */}
      {invoice.status === "sent" ? (
        <BottomSheet
          isOpen={confirmingCancel}
          onOpenChange={(open) => {
            if (!cancelling) setConfirmingCancel(open);
          }}
        >
          <BottomSheet.Portal>
            <BottomSheet.Overlay />
            <BottomSheet.Content>
              <View className="gap-4 pb-6">
                <View className="gap-1">
                  <BottomSheet.Title>{`Cancel ${number}?`}</BottomSheet.Title>
                  <BottomSheet.Description>
                    {`Its visits go back to Ready to invoice. ${number} stays in your records as cancelled and won't be used again.`}
                  </BottomSheet.Description>
                </View>
                <PendingButton
                  variant="danger"
                  pending={cancelling}
                  pendingLabel="Cancelling…"
                  label="Cancel invoice"
                  className="min-h-12 w-full"
                  onPress={() => void cancelInvoice()}
                />
                <Button
                  variant="ghost"
                  className="min-h-11 w-full"
                  isDisabled={cancelling}
                  onPress={() => setConfirmingCancel(false)}
                >
                  Keep invoice
                </Button>
              </View>
            </BottomSheet.Content>
          </BottomSheet.Portal>
        </BottomSheet>
      ) : null}
      {invoice.status === "paid" ? (
        <BottomSheet
          isOpen={confirmingUnpaid}
          onOpenChange={(open) => {
            if (!unmarking) setConfirmingUnpaid(open);
          }}
        >
          <BottomSheet.Portal>
            <BottomSheet.Overlay />
            <BottomSheet.Content>
              <View className="gap-4 pb-6">
                <View className="gap-1">
                  <BottomSheet.Title>{`Mark ${number} as unpaid?`}</BottomSheet.Title>
                  <BottomSheet.Description>
                    It goes back to Waiting on payment.
                  </BottomSheet.Description>
                </View>
                <PendingButton
                  pending={unmarking}
                  pendingLabel="Saving…"
                  label="Mark as unpaid"
                  className="min-h-12 w-full"
                  onPress={() => void markUnpaid()}
                />
                <Button
                  variant="ghost"
                  className="min-h-11 w-full"
                  isDisabled={unmarking}
                  onPress={() => setConfirmingUnpaid(false)}
                >
                  Keep as paid
                </Button>
              </View>
            </BottomSheet.Content>
          </BottomSheet.Portal>
        </BottomSheet>
      ) : null}
    </Screen>
  );
}

function DetailRow({
  label,
  value,
  first = false,
}: {
  label: string;
  value: string;
  first?: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      className={`min-h-12 flex-row items-center justify-between gap-4 px-4 py-2.5 ${first ? "" : "border-t border-separator"}`}
    >
      <Text className="text-muted">{label}</Text>
      <Text className="shrink text-right text-foreground tabular-nums">{value}</Text>
    </View>
  );
}
