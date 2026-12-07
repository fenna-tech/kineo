import {
  formatCad,
  formatDayMonth,
  formatNoteTitle,
  invoiceTotals,
  noteExcerpt,
  noteWords,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  uninvoicedVisits,
  type Visit,
} from "@kineo/shared";
import { Button } from "heroui-native";
import { useToast } from "@/components/toast";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FundingChip } from "@/components/funding-chip";
import { openInvoice, openNewInvoice, openReadyToInvoice } from "@/components/open-invoice";
import { PatientDetailsSheet } from "@/components/patient-details-sheet";
import { Chevron } from "@/components/patient-row";
import { Screen } from "@/components/screen";
import { PatientSkeleton } from "@/components/skeletons";
import { StatusTag } from "@/components/status-tag";
import { Text } from "@/components/text";
import { VisitDateSheet } from "@/components/visit-date-sheet";
import {
  PracticeGate,
  usePendingInvoiceIds,
  usePracticeData,
  usePracticeWriter,
} from "@/data/practice-data";
import { invoiceNumberText } from "@/utils/invoice-list";
import { useThemeColors } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";
import { userMessage } from "@/utils/user-message";
import { patientVisits, visitStatus } from "@/utils/visits";
import { PatientDetails } from "./details";
import { openNote } from "./note";
import { activeFundingsWithType, patientSubtitle } from "./summary";
import { VisitActionsSheet, type VisitAction } from "./visit-actions-sheet";

type Tab = "visits" | "details" | "invoices";

/** The day a monthly practice's next draft is made: this month's draft day, or next month's. */
export function nextDraftDay(today: string, draftDay: number): string {
  const [year = 0, month = 0, day = 0] = today.split("-").map(Number);
  const wraps = day >= draftDay && month === 12;
  const draftYear = wraps ? year + 1 : year;
  const draftMonth = day < draftDay ? month : wraps ? 1 : month + 1;
  return `${String(draftYear).padStart(4, "0")}-${String(draftMonth).padStart(2, "0")}-${String(draftDay).padStart(2, "0")}`;
}

/** The loop icon on "Recurring" and the next invoice row. */
function RepeatIcon({ size = 14 }: { size?: number }) {
  const colors = useThemeColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M17 2l3 3-3 3M4 11V9a4 4 0 014-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 01-4 4H4"
        stroke={colors.primaryStrong}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The person icon on a contact row. */
function PersonIcon() {
  const colors = useThemeColors();
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6"
        stroke={colors.mutedText}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** A row in the card above a resident's notes: an icon, a title, a quiet line and a ›. */
function InfoRow({
  icon,
  title,
  detail,
  first,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  first: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      onPress={onPress}
      className={`min-h-15 flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${
        first ? "" : "border-t border-separator"
      }`}
    >
      {icon}
      <View className="flex-1 gap-0.5">
        <Text className="font-medium text-[15px] text-foreground">{title}</Text>
        <Text className="text-[13px] text-muted">{detail}</Text>
      </View>
      <Chevron />
    </Pressable>
  );
}

/**
 * A patient (or resident, client): who they are and how they're billed, then tabs
 * for their visits (each opens a sheet to edit, re-date or delete it), details and
 * invoices. "New note" is pinned at the bottom, with "Create invoice (N)" beside it
 * while visits are waiting to be invoiced.
 */
function PatientScreen({ patientId, today = new Date() }: { patientId: string; today?: Date }) {
  const writer = usePracticeWriter();
  const {
    patients,
    visits,
    invoices,
    lineItems,
    fundingTypes,
    patientFundings,
    settings,
    noteTemplates,
  } = usePracticeData();
  const pendingInvoices = usePendingInvoiceIds();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("visits");
  const [editing, setEditing] = useState(false);
  // The visit whose sheet is open (kept after closing so it slides away whole), and
  // the one whose date is being changed.
  const [chosen, setChosen] = useState<Visit | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [redating, setRedating] = useState<Visit | null>(null);

  const patient = patients.find((candidate) => candidate.id === patientId);
  const visitList = useMemo(() => patientVisits(visits, patientId), [visits, patientId]);
  const words = personWords(resolvedPersonTerm(settings));
  const notes = noteWords();

  if (!patient) {
    return (
      <Screen back title={`${words.Singular} not found`}>
        <Text className="text-muted">
          This {words.singular} isn't on this phone any more. Go back and pick someone from{" "}
          {words.Plural}.
        </Text>
      </Screen>
    );
  }

  const todayDate = localDate(today);
  const toInvoice = uninvoicedVisits(visitList);
  const active = activeFundingsWithType(patient.id, patientFundings, fundingTypes, todayDate);
  const subtitle = patientSubtitle(patient, settings, visits, todayDate);
  const monthly = settings.invoiceFrequency === "monthly";
  const groups = resolvedFieldGroups(settings);
  const contacts = groups.includes("contacts") ? (patient.profileDetails.contacts ?? []) : [];
  const contact = contacts.find((candidate) => candidate.poa === true) ?? contacts[0];
  const billContact = contacts.find((candidate) => candidate.billTo === true);
  const patientInvoices = invoices
    .filter((invoice) => invoice.patientId === patient.id)
    .toSorted((a, b) => b.number - a.number);
  const visitsLabel = notes.singular === "note" ? "Visits" : notes.Plural;
  const tabs: { key: Tab; label: string }[] = [
    { key: "visits", label: visitsLabel },
    { key: "details", label: "Details" },
    { key: "invoices", label: "Invoices" },
  ];

  async function deleteVisit(visit: Visit) {
    try {
      const deleted = await writer.deleteVisit(visit.id);
      // Stays until used or swiped away: it's the only way back (design brief).
      toast.show({
        label: "Visit deleted",
        duration: "persistent",
        actionLabel: "Undo",
        onActionPress: ({ hide }) => {
          hide();
          writer.restoreVisit(deleted).catch((caught: unknown) => {
            toast.show({
              variant: "danger",
              label: userMessage(caught) ?? "The visit couldn't be put back. Try again.",
            });
          });
        },
      });
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold patient details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "The visit couldn't be deleted. Try again.",
      });
    }
  }

  function act(visit: Visit, action: VisitAction) {
    if (!patient) return;
    if (action === "edit") openNote(patient.id, visit.id);
    else if (action === "date") setRedating(visit);
    else if (action === "delete") void deleteVisit(visit);
    else if (visit.invoiceId !== null) openInvoice(visit.invoiceId);
  }

  const newNote = `New ${notes.singular}`;
  const footer =
    toInvoice.length > 0 && !monthly ? (
      <View className="flex-row gap-3">
        <Button variant="outline" className="min-h-12 flex-1" onPress={() => openNote(patient.id)}>
          {newNote}
        </Button>
        <Button className="min-h-12 flex-1" onPress={() => openNewInvoice(patient.id)}>
          {`Create invoice (${toInvoice.length})`}
        </Button>
      </View>
    ) : (
      <Button className="min-h-12 w-full" onPress={() => openNote(patient.id)}>
        {newNote}
      </Button>
    );

  return (
    <Screen
      back
      backLabel={`Back to ${words.Plural}`}
      title={patient.fullName}
      subtitle={subtitle}
      footer={footer}
      aside={
        <Button
          variant="ghost"
          className="min-h-11"
          accessibilityLabel="Edit details"
          onPress={() => setEditing(true)}
        >
          <Button.Label className="text-link">Edit</Button.Label>
        </Button>
      }
    >
      {/* Mounted closed: HeroUI's sheet only slides up when isOpen changes to true. */}
      <PatientDetailsSheet patient={patient} isOpen={editing} onClose={() => setEditing(false)} />
      <VisitActionsSheet
        visit={chosen}
        status={chosen && visitStatus(chosen, invoices)}
        isOpen={choosing}
        today={todayDate}
        noteWord={notes.singular}
        onAction={(action) => {
          if (chosen) act(chosen, action);
        }}
        onClose={() => setChoosing(false)}
      />
      <VisitDateSheet
        visit={redating}
        isOpen={redating !== null}
        today={todayDate}
        onClose={() => setRedating(null)}
      />

      <View className="-mt-3 flex-row flex-wrap items-center gap-2">
        {active.length === 0 ? (
          <FundingChip variant="selfPay" label="Self-pay" />
        ) : (
          active.map(({ funding, type }) => (
            <FundingChip key={funding.id} variant="funding" label={type.name} />
          ))
        )}
        {monthly ? (
          <View
            accessible
            accessibilityLabel="Recurring"
            className="flex-row items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5"
          >
            <RepeatIcon size={12} />
            <Text className="text-[13px] text-accent-soft-foreground">Recurring</Text>
          </View>
        ) : toInvoice.length > 0 && tab !== "visits" ? (
          // The Visits tab lists every visit with its own Not invoiced tag, so this one
          // would only repeat them; the other tabs don't show the visits.
          <StatusTag status="uninvoiced" />
        ) : null}
      </View>

      <View accessibilityRole="tablist" className="flex-row rounded-md bg-default p-0.5">
        {tabs.map(({ key, label }) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            onPress={() => setTab(key)}
            className={`min-h-11 flex-1 items-center justify-center rounded ${
              tab === key ? "border border-border bg-surface" : ""
            }`}
          >
            <Text
              className={`text-sm ${tab === key ? "font-medium text-foreground" : "text-muted"}`}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === "visits" ? (
        <View className="gap-4">
          {contact || monthly ? (
            <View className="overflow-hidden rounded-lg border border-border bg-surface">
              {contact ? (
                <InfoRow
                  first
                  icon={<PersonIcon />}
                  title={contact.name}
                  detail={[
                    contact.relationship,
                    contact.poa === true ? "POA" : undefined,
                    contact.phone,
                  ]
                    .filter((part): part is string => part !== undefined && part.trim() !== "")
                    .join(" · ")}
                  onPress={() => setTab("details")}
                />
              ) : null}
              {monthly ? (
                <InfoRow
                  first={!contact}
                  icon={<RepeatIcon size={18} />}
                  title={`Next invoice ${formatDayMonth(nextDraftDay(todayDate, settings.draftDay), todayDate)}`}
                  detail={`Monthly · Bill to ${
                    billContact?.name ?? active[0]?.type.recipientName.trim() ?? patient.fullName
                  }`}
                  onPress={openReadyToInvoice}
                />
              ) : null}
            </View>
          ) : null}

          {notes.singular !== "note" ? (
            <Text accessibilityRole="header" className="text-sm text-muted">
              {notes.Plural}
            </Text>
          ) : null}

          {visitList.length === 0 ? (
            <Text className="text-sm text-muted">
              No visits yet. Tap {newNote} to write the first.
            </Text>
          ) : (
            <View
              accessibilityLabel={visitsLabel}
              className="overflow-hidden rounded-lg border border-border bg-surface"
            >
              {visitList.map((visit, index) => {
                const status = visitStatus(visit, invoices);
                const date =
                  visit.visitDate === todayDate
                    ? "Today"
                    : formatDayMonth(visit.visitDate, todayDate);
                const templateName = noteTemplates.find(
                  (template) => template.id === visit.templateId,
                )?.name;
                const heading = monthly ? (templateName ?? notes.Singular) : date;
                const excerpt = noteExcerpt(visit.note, 90);
                return (
                  <Pressable
                    key={visit.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatNoteTitle(visit.visitDate, todayDate)}, ${excerpt}`}
                    accessibilityHint="Opens what you can do with this visit"
                    onPress={() => {
                      setChosen(visit);
                      setChoosing(true);
                    }}
                    className={`gap-1 px-4 py-3 active:opacity-70 ${
                      index > 0 ? "border-t border-separator" : ""
                    }`}
                  >
                    <View className="min-h-7 flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <Text className="shrink font-semibold text-[15px] text-foreground">
                        {heading}
                      </Text>
                      {monthly ? (
                        <Text className="text-[13px] text-muted tabular-nums">{date}</Text>
                      ) : (
                        <StatusTag status={status} />
                      )}
                    </View>
                    <Text numberOfLines={1} className="text-sm text-muted">
                      {excerpt === "" ? "No note." : excerpt}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {tab === "details" ? (
        <PatientDetails
          patient={patient}
          settings={settings}
          activeFundings={active}
          patientFundings={patientFundings}
          fundingTypes={fundingTypes}
          today={todayDate}
          onEdit={() => setEditing(true)}
        />
      ) : null}

      {tab === "invoices" ? (
        patientInvoices.length === 0 ? (
          <Text className="text-sm text-muted">No invoices yet. Create one from the visits.</Text>
        ) : (
          <View
            accessibilityLabel="Invoices"
            className="overflow-hidden rounded-lg border border-border bg-surface"
          >
            {patientInvoices.map((invoice, index) => {
              const number = invoiceNumberText(invoice, settings, pendingInvoices);
              const total = formatCad(
                invoiceTotals(
                  lineItems.filter((line) => line.invoiceId === invoice.id),
                  invoice,
                ).totalCents,
              );
              return (
                <Pressable
                  key={invoice.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${number}, ${total}`}
                  onPress={() => openInvoice(invoice.id)}
                  className={`min-h-14 flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${
                    index > 0 ? "border-t border-separator" : ""
                  }`}
                >
                  <View className="flex-1 gap-0.5">
                    <Text className="font-medium text-[15px] text-foreground tabular-nums">
                      {total}
                    </Text>
                    <Text className="text-[13px] text-muted tabular-nums">{number}</Text>
                  </View>
                  <StatusTag status={invoice.status} />
                </Pressable>
              );
            })}
          </View>
        )
      ) : null}
    </Screen>
  );
}

/** Patient, behind a skeleton in its shape until the practice has been read. */
export function Patient({ patientId, today }: { patientId: string; today?: Date }) {
  return (
    <PracticeGate skeleton={(showBlocks) => <PatientSkeleton showBlocks={showBlocks} />}>
      <PatientScreen patientId={patientId} {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
