import {
  billToProblems,
  countLabel,
  formatCad,
  formatDayMonth,
  invoiceNumberLabel,
  formatTodayTitle,
  invoiceTotals,
  lineDateLabel,
  lineTotalCents,
  notYetOnServerCopy,
  resolvedBillTo,
  type LineItem,
} from "@kineo/shared";
import { router } from "expo-router";
import { BottomSheet, Button, Card, Checkbox, Switch } from "heroui-native";
import { useToast } from "@/components/toast";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, findNodeHandle, Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { StatusTag } from "@/components/status-tag";
import { openInvoicePreview } from "@/components/open-invoice";
import { PendingButton } from "@/components/pending-button";
import { PriceItemSheet } from "@/components/price-item-sheet";
import { Screen } from "@/components/screen";
import { Notice } from "@/components/states";
import { Text } from "@/components/text";
import { FormSkeleton } from "@/components/skeletons";
import {
  PracticeGate,
  useInvoicePending,
  usePracticeData,
  usePracticeWriter,
} from "@/data/practice-data";
import { useSyncStatus } from "@/sync/first-sync-gate";
import { editorLines, editorVisits, formatRate } from "@/utils/invoice-editor";
import { localDate } from "@/utils/local-date";
import { userMessage } from "@/utils/user-message";
import { useThemeColors } from "@/theme/theme-colors";
import { BillToCard, type BillToFocus } from "./bill-to-card";
import { InvoiceDetail } from "./detail";

const DELETE_FAILED = "The draft couldn't be deleted. Try again.";
const CHANGE_FAILED = "That change couldn't be saved. Try again.";

/**
 * An invoice. A draft opens in the editor, kept short: who it's for and how many
 * visits (open to change them), one collapsed row per line (open one to change its
 * quantity or remove it), "+ Add line item" from the price list, the tax switch and
 * the totals, with Preview and send pinned. Sent and paid invoices open their detail.
 */
function InvoiceScreen({ invoiceId, today = new Date() }: { invoiceId: string; today?: Date }) {
  const writer = usePracticeWriter();
  const {
    invoices,
    patients,
    visits,
    lineItems,
    priceItems,
    settings,
    fundingTypes,
    patientFundings,
  } = usePracticeData();
  const status = useSyncStatus();
  const { toast } = useToast();
  const colors = useThemeColors();
  // Until it reaches the server, its number may still change (another device used it).
  const notOnServer = useInvoicePending(invoiceId);
  const [showVisits, setShowVisits] = useState(false);
  const [openLineId, setOpenLineId] = useState<string | null>(null);
  const [addingLine, setAddingLine] = useState(false);
  const [newItem, setNewItem] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Asks one line to take screen-reader focus (`n` makes a repeat request count).
  const [focusLine, setFocusLine] = useState<{ lineId: string; n: number } | null>(null);
  const focus = useRef<BillToFocus>({ details: {}, alert: { current: null } });

  const invoice = invoices.find((candidate) => candidate.id === invoiceId);
  const lines = useMemo(() => editorLines(lineItems, invoiceId), [lineItems, invoiceId]);

  if (!invoice) {
    return (
      <Screen back title="Invoice not found">
        <Text className="text-muted">
          This invoice isn't on this phone any more. Go back and pick one from Invoices.
        </Text>
      </Screen>
    );
  }

  if (invoice.status !== "draft") {
    return <InvoiceDetail invoice={invoice} today={today} />;
  }

  /** Runs a change; a refused one becomes a toast that says what to do. */
  function attempt(change: () => Promise<unknown>): void {
    change().catch((caught: unknown) => {
      // A rule's own message is safe to show; anything else may hold patient details.
      const message =
        caught instanceof RangeError
          ? "Quantity must be a whole number of at least 1."
          : (userMessage(caught) ?? CHANGE_FAILED);
      toast.show({ variant: "danger", label: message });
    });
  }

  const todayDate = localDate(today);
  const patient = patients.find((candidate) => candidate.id === invoice.patientId);
  const number = invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
  const totals = invoiceTotals(lines, invoice);
  const waiting = notOnServer;
  const offline = notYetOnServerCopy("phone");
  const shownVisits = editorVisits(visits, invoice, false);
  const visitsOnIt = shownVisits.filter((visit) => visit.invoiceId === invoice.id).length;
  // Offline, say the draft is safe on the phone (the notice above covers a new one not yet uploaded).
  const savedHere = status?.connected === false && !waiting ? " · Saved on this device" : "";
  const summary = `${patient?.fullName ?? "Unknown patient"} · ${countLabel(visitsOnIt, "visit")}${savedHere}`;
  const taxRate = invoice.taxEnabled
    ? invoice.taxRateBasisPoints
    : settings.defaultTaxRateBasisPoints;

  const visitDate = (date: string) =>
    date === todayDate ? formatTodayTitle(todayDate) : formatDayMonth(date, todayDate);

  function addLine(priceItemId: string) {
    if (!invoice) return;
    setAddingLine(false);
    attempt(() => writer.addLine(invoice.id, priceItemId));
  }

  /** "+ New price list item": the line sheet gives way to the new-item sheet. */
  function startNewItem() {
    setAddingLine(false);
    setNewItem(true);
  }

  function saveDraft() {
    // Every change is already saved on this phone; this only confirms it and leaves.
    toast.show("Draft saved");
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  /**
   * Deletes this draft: its visits go back to Ready to invoice. Opened from the Invoices
   * list, going back lands on the list. Opened from Home or a patient (the same screen sits
   * in each tab's stack), back would land on a screen that no longer lists it, so
   * Invoices is opened instead. A refusal keeps the sheet open.
   */
  async function deleteDraft() {
    if (!invoice) return;
    setDeleting(true);
    try {
      await writer.deleteDraftInvoice(invoice.id);
    } catch (caught) {
      setDeleting(false);
      toast.show({ variant: "danger", label: userMessage(caught) ?? DELETE_FAILED });
      return;
    }
    setDeleting(false);
    setConfirmingDelete(false);
    toast.show("Draft deleted");
    if (router.canGoBack()) router.back();
    else router.replace("/(invoices)");
  }

  // What stops this invoice being sent that the phone can show next to its field: a missing
  // recipient, detail or line date. (A blank patient name can't be fixed here.)
  const billTo = resolvedBillTo(invoice, patient ?? null);
  const visitDates = visits
    .filter((visit) => visit.invoiceId === invoice.id)
    .map((visit) => visit.visitDate);
  const problems = billToProblems({ billTo, lines, visitDates }).filter(
    (problem) => problem.target.kind !== "patientName",
  );
  const funded = billTo.kind === "funding";
  const pillDates = [...new Set(visitDates)].toSorted();
  const dateProblemLineId = problems.find((problem) => problem.target.kind === "lineDate")?.target;

  /** Preview and send: opens the preview, or shows the first Bill to problem and goes to it. */
  function previewAndSend() {
    if (!invoice) return;
    const [first] = problems;
    if (!first) {
      openInvoicePreview(invoice.id);
      return;
    }
    if (first.target.kind === "detail") {
      focus.current.details[first.target.detailId]?.focus();
    } else if (first.target.kind === "lineDate") {
      // Open the line, and its date choices take focus once they're on screen.
      setOpenLineId(first.target.lineId);
      setFocusLine((current) => ({
        lineId: first.target.kind === "lineDate" ? first.target.lineId : "",
        n: (current?.n ?? 0) + 1,
      }));
    } else {
      const node = findNodeHandle(focus.current.alert.current);
      if (node !== null && node !== undefined) AccessibilityInfo.setAccessibilityFocus(node);
    }
  }

  const footer = (
    <View className="gap-1">
      {waiting ? <Text className="pb-1 text-sm text-foreground">{offline.explanation}</Text> : null}
      <Button className="min-h-12 w-full" isDisabled={waiting} onPress={previewAndSend}>
        Preview and send
      </Button>
      <Button variant="ghost" className="min-h-11 w-full" onPress={saveDraft}>
        Save draft
      </Button>
    </View>
  );

  return (
    <Screen
      back
      title={waiting ? offline.title : number}
      aside={<StatusTag status={invoice.status} size="md" />}
      footer={footer}
    >
      <View className="-mt-4 gap-1">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="shrink text-sm text-muted">{summary}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showVisits ? "Done changing visits" : "Change visits"}
            accessibilityState={{ expanded: showVisits }}
            onPress={() => setShowVisits((shown) => !shown)}
            className="min-h-11 justify-center active:opacity-70"
          >
            <Text className="text-[13px] font-medium text-link">
              {showVisits ? "Done" : "Change visits"}
            </Text>
          </Pressable>
        </View>
        {waiting ? (
          <>
            {status?.connected === false ? (
              <View className="py-2">
                <Notice
                  tone="waiting"
                  icon="cloudOff"
                  title="You're offline"
                  body="Saved on this phone. Syncs when you're back online."
                />
              </View>
            ) : null}
            <Text className="text-sm text-foreground">
              <Text className="text-muted">{offline.numberLabel}: </Text>
              {offline.numberValue}
            </Text>
          </>
        ) : null}
      </View>

      {patient ? (
        <BillToCard
          key={billTo.kind === "funding" ? (billTo.patientFundingId ?? "funding") : "patient"}
          invoice={invoice}
          billTo={billTo}
          patient={patient}
          fundings={patientFundings}
          types={fundingTypes}
          today={todayDate}
          problems={problems}
          focus={focus}
        />
      ) : null}

      {showVisits ? (
        shownVisits.length === 0 ? (
          <Text className="text-sm text-muted">This patient has no visits to add.</Text>
        ) : (
          <Card accessibilityLabel="Visits" className="px-4 py-0">
            {shownVisits.map((visit, index) => {
              const date = visitDate(visit.visitDate);
              const selected = visit.invoiceId === invoice.id;
              const toggle = () =>
                attempt(() => writer.setVisitOnInvoice(invoice.id, visit.id, !selected));
              return (
                // The whole row is the target; the box inside only shows the state.
                <Pressable
                  key={visit.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={date}
                  accessibilityState={{ checked: selected }}
                  onPress={toggle}
                  className={`min-h-13 flex-row items-center gap-3 py-2 ${index > 0 ? "border-t border-separator" : ""}`}
                >
                  <Checkbox
                    isSelected={selected}
                    onSelectedChange={toggle}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  />
                  <Text className="text-foreground">{date}</Text>
                </Pressable>
              );
            })}
          </Card>
        )
      ) : null}

      <Card accessibilityLabel="Line items" className="p-0">
        {lines.length === 0 ? (
          <Text className="px-4 py-4 text-sm text-muted">No line items yet.</Text>
        ) : (
          lines.map((line, index) => (
            <LineRow
              key={line.id}
              line={line}
              first={index === 0}
              dates={
                funded
                  ? {
                      label: lineDateLabel(line.serviceDate),
                      choices: pillDates.map((date) => ({
                        date,
                        label: visitDate(date),
                        selected: line.serviceDate === date,
                      })),
                      problem:
                        dateProblemLineId?.kind === "lineDate" &&
                        dateProblemLineId.lineId === line.id,
                      focus: focusLine?.lineId === line.id ? focusLine.n : 0,
                      onPick: (date) => attempt(() => writer.setLineServiceDate(line.id, date)),
                    }
                  : null
              }
              open={openLineId === line.id}
              onToggle={() => setOpenLineId((current) => (current === line.id ? null : line.id))}
              onQuantity={(quantity) => attempt(() => writer.setLineQuantity(line.id, quantity))}
              onRemove={() => {
                setOpenLineId(null);
                attempt(() => writer.removeLine(line.id));
              }}
            />
          ))
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add line"
          onPress={() => setAddingLine(true)}
          className={`min-h-12 flex-row items-center gap-2 px-4 active:opacity-70 ${lines.length === 0 ? "" : "border-t border-separator"}`}
        >
          <Svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Path
              d="M12 5v14M5 12h14"
              stroke={colors.textOnTint}
              strokeWidth={2}
              strokeLinecap="round"
            />
          </Svg>
          <Text className="font-medium" style={{ color: colors.textOnTint }}>
            Add line
          </Text>
        </Pressable>
      </Card>

      <Card className="px-4 py-0.5">
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={`Add tax (${formatRate(taxRate)})`}
          accessibilityState={{ checked: invoice.taxEnabled }}
          onPress={() => attempt(() => writer.setTax(invoice.id, !invoice.taxEnabled))}
          className="min-h-13 flex-row items-center justify-between gap-3"
        >
          <Text className="shrink text-foreground">Add tax ({formatRate(taxRate)})</Text>
          <Switch
            isSelected={invoice.taxEnabled}
            onSelectedChange={(enabled) => attempt(() => writer.setTax(invoice.id, enabled))}
            // HeroUI Native draws the off track from --default, too faint on a card (as in Profile).
            animation={{
              backgroundColor: { value: [colors.controlTrack, colors.primaryStrong] },
            }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>
      </Card>

      {/* Subtotal and tax only matter once tax is on; the total always shows. */}
      <View accessibilityLabel="Totals" className="gap-2 px-1">
        {invoice.taxEnabled ? (
          <>
            <TotalRow label="Subtotal" amount={formatCad(totals.subtotalCents)} />
            <TotalRow
              label={`Tax (${formatRate(invoice.taxRateBasisPoints)})`}
              amount={formatCad(totals.taxCents)}
            />
          </>
        ) : null}
        <TotalRow label="Total" amount={formatCad(totals.totalCents)} strong />
      </View>

      <Button
        variant="ghost"
        className="min-h-11 self-start"
        onPress={() => setConfirmingDelete(true)}
      >
        <Button.Label className="text-danger">Delete draft</Button.Label>
      </Button>

      <BottomSheet
        isOpen={confirmingDelete}
        onOpenChange={(open) => {
          if (!deleting) setConfirmingDelete(open);
        }}
      >
        <BottomSheet.Portal>
          <BottomSheet.Overlay />
          <BottomSheet.Content>
            <View className="gap-3 pb-6">
              <BottomSheet.Title>Delete this draft?</BottomSheet.Title>
              <Text className="text-muted">
                Its visits go back to Ready to invoice. This can't be undone.
              </Text>
              <PendingButton
                variant="primary"
                className="min-h-12 w-full bg-danger"
                label="Delete draft"
                pendingLabel="Deleting…"
                pending={deleting}
                onPress={() => void deleteDraft()}
              />
              <Button
                variant="ghost"
                className="min-h-11 w-full"
                isDisabled={deleting}
                onPress={() => setConfirmingDelete(false)}
              >
                Keep draft
              </Button>
            </View>
          </BottomSheet.Content>
        </BottomSheet.Portal>
      </BottomSheet>

      <BottomSheet isOpen={addingLine} onOpenChange={setAddingLine}>
        <BottomSheet.Portal>
          <BottomSheet.Overlay />
          <BottomSheet.Content>
            <View className="gap-3 pb-6">
              <BottomSheet.Title>Add line item</BottomSheet.Title>
              {priceItems.length === 0 ? (
                <Text className="text-sm text-muted">Your price list is empty.</Text>
              ) : (
                <View accessibilityLabel="Your price list">
                  {priceItems.map((item, index) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${item.name}, ${formatCad(item.unitPriceCents)}`}
                      onPress={() => addLine(item.id)}
                      className={`min-h-13 flex-row items-center justify-between gap-3 active:opacity-70 ${index > 0 ? "border-t border-separator" : ""}`}
                    >
                      <Text className="shrink text-foreground">{item.name}</Text>
                      <Text className="text-muted tabular-nums">
                        {formatCad(item.unitPriceCents)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                onPress={startNewItem}
                className="min-h-13 justify-center border-t border-separator active:opacity-70"
              >
                <Text className="font-medium text-link">+ New price list item</Text>
              </Pressable>
            </View>
          </BottomSheet.Content>
        </BottomSheet.Portal>
      </BottomSheet>

      <PriceItemSheet
        isOpen={newItem}
        onOpenChange={setNewItem}
        onAdded={(item) => addLine(item.id)}
      />
    </Screen>
  );
}

/** What a funded invoice's line needs to show and change its visit date. */
interface LineDates {
  /** "4 Nov", or "Pick a date". */
  label: string;
  choices: { date: string; label: string; selected: boolean }[];
  /** This line is the one Preview and send is waiting on. */
  problem: boolean;
  /** Counts up each time this line is asked to take screen-reader focus; 0 for never. */
  focus: number;
  onPick: (date: string) => void;
}

/**
 * One line, collapsed to its name, quantity and amount. Opening it shows the unit
 * price, − and + for the quantity, and Remove.
 */
function LineRow({
  line,
  first,
  dates,
  open,
  onToggle,
  onQuantity,
  onRemove,
}: {
  line: LineItem;
  first: boolean;
  /** On a funded invoice: the line's date and the visit dates to choose from. Otherwise null. */
  dates: LineDates | null;
  open: boolean;
  onToggle: () => void;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const amount = formatCad(lineTotalCents(line));
  const colors = useThemeColors();
  const pillsRef = useRef<ComponentRef<typeof View>>(null);
  const focusRequest = dates?.focus ?? 0;
  // Asked to take focus (Preview and send found this line undated): once its choices are open.
  useEffect(() => {
    if (focusRequest === 0 || !open) return;
    const node = findNodeHandle(pillsRef.current);
    if (node !== null && node !== undefined) AccessibilityInfo.setAccessibilityFocus(node);
  }, [focusRequest, open]);
  const title = dates ? `${dates.label} \u00b7 ${line.name}` : line.name;
  // Under the name: the visit date on a funded invoice, then the quantity ("4 Nov · qty 2").
  const under = dates ? `${dates.label} · qty ${line.quantity}` : `qty ${line.quantity}`;
  const summary = (
    <>
      <View className="shrink gap-0.5">
        <Text className="text-foreground">{line.name}</Text>
        <Text
          className="text-xs tabular-nums"
          style={{ color: dates?.problem ? colors.error : colors.mutedText }}
        >
          {under}
        </Text>
      </View>
      <Text className="font-medium text-foreground tabular-nums">{amount}</Text>
    </>
  );
  const border = first ? "" : "border-t border-separator";

  return (
    <View accessibilityLabel={line.name} className={`px-4 ${border}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${line.quantity} ×, ${amount}`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        className="min-h-13 flex-row items-center justify-between gap-3 py-2.5 active:opacity-70"
      >
        {summary}
      </Pressable>
      {open && dates ? (
        <View className="gap-2 pb-3">
          <Text className="text-sm text-muted">Visit date</Text>
          <View
            ref={pillsRef}
            accessible
            accessibilityRole="radiogroup"
            accessibilityLabel={`Visit date for ${line.name}`}
            className="flex-row flex-wrap gap-2"
          >
            {dates.choices.map((choice) => (
              <Pressable
                key={choice.date}
                accessibilityRole="radio"
                accessibilityLabel={choice.label}
                accessibilityState={{ checked: choice.selected }}
                onPress={() => dates.onPick(choice.date)}
                className="min-h-11 justify-center rounded-full border px-4 active:opacity-70"
                style={{
                  backgroundColor: choice.selected ? colors.tint : undefined,
                  borderColor: choice.selected ? colors.primaryStrong : colors.inputEdge,
                }}
              >
                <Text
                  className="font-medium"
                  style={{ color: choice.selected ? colors.textOnTint : colors.text }}
                >
                  {choice.label}
                </Text>
              </Pressable>
            ))}
          </View>
          {dates.problem ? (
            <Text className="text-sm" style={{ color: colors.error }}>
              Pick a visit date for each line item before sending.
            </Text>
          ) : null}
        </View>
      ) : null}
      {open ? (
        <View className="flex-row items-center justify-between gap-3 pb-3">
          <Text className="shrink text-sm text-muted tabular-nums">
            {formatCad(line.unitPriceCents)} each
          </Text>
          <View className="flex-row items-center gap-1">
            <Button
              isIconOnly
              variant="secondary"
              className="size-11"
              accessibilityLabel={`One fewer ${line.name}`}
              isDisabled={line.quantity <= 1}
              onPress={() => onQuantity(line.quantity - 1)}
            >
              <Button.Label>−</Button.Label>
            </Button>
            <Text
              accessibilityLabel={`Quantity of ${line.name}: ${line.quantity}`}
              className="min-w-8 text-center font-medium text-foreground"
            >
              {line.quantity}
            </Text>
            <Button
              isIconOnly
              variant="secondary"
              className="size-11"
              accessibilityLabel={`One more ${line.name}`}
              onPress={() => onQuantity(line.quantity + 1)}
            >
              <Button.Label>+</Button.Label>
            </Button>
            <Button
              variant="ghost"
              className="-mr-3 min-h-11"
              accessibilityLabel={`Remove ${line.name}`}
              onPress={onRemove}
            >
              Remove
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function TotalRow({
  label,
  amount,
  strong = false,
}: {
  label: string;
  amount: string;
  strong?: boolean;
}) {
  return (
    <View accessibilityLabel={`${label}: ${amount}`} className="flex-row justify-between gap-3">
      <Text className={strong ? "font-semibold text-base text-foreground" : "text-muted"}>
        {label}
      </Text>
      <Text
        className={`tabular-nums ${strong ? "font-semibold text-base text-foreground" : "text-muted"}`}
      >
        {amount}
      </Text>
    </View>
  );
}

/** Invoice, behind a skeleton in its shape until the practice has been read. */
export function Invoice({ invoiceId, today }: { invoiceId: string; today?: Date }) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => <FormSkeleton title="Invoice" showBlocks={showBlocks} />}
    >
      <InvoiceScreen invoiceId={invoiceId} {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
