import { Button } from "@heroui/react";
import { Plus } from "@gravity-ui/icons";
import {
  activeFundingsFor,
  countLabel,
  daysInCalendarMonth,
  daysInResidence,
  endedFundingsFor,
  formatDayMonthYear,
  formatDayMonth,
  formatEdited,
  formatFundingPeriod,
  formatCad,
  formatLastVisit,
  fundingEndedOn,
  formatTodayTitle,
  isNoteLocked,
  noteWords,
  invoiceNumberLabel,
  invoiceTotals,
  isNoteShortened,
  lastVisit,
  billingMonthFor,
  localDateString,
  monthlyChargeCents,
  resolvedFieldGroups,
  noteExcerpt,
  uninvoicedVisits,
  visitItemsSummary,
  type InvoiceStatus,
  type PatientFunding,
  type Visit,
} from "@kineo/shared";
import { useMemo, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { FundingDialog } from "../components/FundingDialog";
import { PatientFacts } from "../components/PatientFacts";
import { PatientDetailsDialog } from "../components/PatientDetailsDialog";
import { VisitActions } from "../components/VisitActions";
import { VisitDateDialog } from "../components/VisitDateDialog";
import { PendingButton } from "../components/PendingButton";
import { Screen } from "../components/Screen";
import { StatusTag } from "../components/StatusTag";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

type VisitStatus = InvoiceStatus | "uninvoiced";

type Tab = "notes" | "invoices" | "funding";

/** "January 2027" for a month number and year, in the device's language. */
function monthYear(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleString("en-CA", { month: "long", year: "numeric" });
}

/** What is being done, so only that action's button shows it. */
type Action = "invoice";

/** Newest visit first; same-day visits by when they were created. */
function newestFirst(a: Visit, b: Visit): number {
  if (a.visitDate !== b.visitDate) return a.visitDate < b.visitDate ? 1 : -1;
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

/**
 * Patient: who they are on the left; on the right, tabs for their visits (each with
 * its invoice status, a line of its note and a "⋯" menu), invoices and funding.
 * "New note" opens the note editor; "Create invoice" sits at the top right.
 */
export function Patient() {
  const { patientId = "" } = useParams();
  const store = useStore();
  const navigate = useNavigate();
  const {
    patients,
    visits,
    invoices,
    lineItems,
    fundingTypes,
    patientFundings,
    visitItems,
    settings,
    noteTemplates,
  } = usePracticeData();
  const [tab, setTab] = useState<Tab>("notes");
  // The funding dialog: open for a new funding (null) or to edit one.
  const [dialog, setDialog] = useState<{ funding: PatientFunding | null } | null>(null);
  const [editing, setEditing] = useState(false);
  // The visit whose date is being changed, if any.
  const [redating, setRedating] = useState<Visit | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(() => new Set());
  const busy = action !== null;

  function toggleNote(visitId: string) {
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(visitId)) {
        next.delete(visitId);
      } else {
        next.add(visitId);
      }
      return next;
    });
  }

  const patient = patients.find((candidate) => candidate.id === patientId);
  const patientVisits = useMemo(
    () => visits.filter((visit) => visit.patientId === patientId).toSorted(newestFirst),
    [visits, patientId],
  );

  if (!patient) {
    // Gone or never existed: Home is the only sensible place to go.
    return <Navigate to="/" replace />;
  }

  const today = localDateString(new Date());
  const last = lastVisit(visits, patient.id);
  const toInvoice = uninvoicedVisits(patientVisits);
  const statusOf = (visit: Visit): VisitStatus =>
    visit.invoiceId === null
      ? "uninvoiced"
      : (invoices.find((invoice) => invoice.id === visit.invoiceId)?.status ?? "uninvoiced");
  const lockedFor = (visit: Visit) => {
    const status = statusOf(visit);
    return isNoteLocked(status === "uninvoiced" ? null : status);
  };
  const groups = resolvedFieldGroups(settings);
  const words = noteWords(settings.practiceType);
  const stay = patient.profileDetails;
  const subtitle = [
    groups.includes("room") && stay.room ? `Room ${stay.room}` : null,
    groups.includes("room") && stay.wing ? `${stay.wing} wing` : null,
    groups.includes("stay_dates") && stay.admittedOn
      ? `admitted ${formatDayMonthYear(stay.admittedOn)}`
      : null,
    groups.includes("reason") && last ? formatLastVisit(last.visitDate, today) : null,
    groups.includes("reason") ? patient.reasonForVisit : null,
  ]
    .filter((part): part is string => part !== null && part !== "")
    .join(" · ");
  const patientInvoices = invoices
    .filter((invoice) => invoice.patientId === patient.id)
    .toSorted((a, b) => b.number - a.number);

  /** The monthly banner: the next draft and, with a rate, what it will charge. */
  const nextInvoice = (() => {
    if (settings.invoiceFrequency !== "monthly") return null;
    const [year = 0, month = 0, day = 0] = today.split("-").map(Number);
    const draftDay = settings.draftDay;
    const wraps = day >= draftDay && month === 12;
    const draftYear2 = wraps ? year + 1 : year;
    const draftMonth = day < draftDay ? month : wraps ? 1 : month + 1;
    const draftOn = `${String(draftYear2).padStart(4, "0")}-${String(draftMonth).padStart(2, "0")}-${String(draftDay).padStart(2, "0")}`;
    const title = `Next invoice: ${monthYear(draftYear2, draftMonth)} draft on ${formatDayMonth(draftOn)}`;
    const rate = stay.monthlyRateCents;
    const billed = billingMonthFor(draftOn, draftDay);
    if (rate === undefined || billed === null) return { title, detail: null };
    const charge = monthlyChargeCents(
      rate,
      daysInResidence(stay, billed),
      daysInCalendarMonth(billed.year, billed.month),
    );
    const label = stay.monthlyRateLabel?.trim() || "Monthly care";
    return { title, detail: `${label} ${formatCad(charge)}` };
  })();

  function startNote() {
    void navigate(`/patients/${patient?.id ?? ""}/note`);
  }

  async function invoiceVisits() {
    if (!patient) return;
    setAction("invoice");
    try {
      const invoice = await store.createInvoice(
        patient.id,
        toInvoice.map((visit) => visit.id),
      );
      void navigate(`/invoices/${invoice.id}`);
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setAction(null);
    }
  }

  const withType = (fundings: PatientFunding[]) =>
    fundings.flatMap((funding) => {
      const type = fundingTypes.find((candidate) => candidate.id === funding.fundingTypeId);
      return type ? [{ funding, type }] : [];
    });
  const activeFundings = withType(activeFundingsFor(patient.id, patientFundings, today));
  const endedFundings = withType(endedFundingsFor(patient.id, patientFundings, today));

  async function endFunding(funding: PatientFunding) {
    try {
      await store.endPatientFunding(funding.id);
      notify("Funding ended", () => {
        store.undoEndPatientFunding(funding.id).catch((caught: unknown) => {
          const message = userMessage(caught);
          if (message === null) throw caught;
          notifyError(message);
        });
      });
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    }
  }

  const frequency = settings.invoiceFrequency;
  const notesTab = tab === "notes";
  const invoicesTab = tab === "invoices";
  const fundingTab = tab === "funding";
  const tabs: { key: Tab; label: string }[] = [
    { key: "notes", label: words.Plural },
    { key: "invoices", label: `Invoices (${patientInvoices.length})` },
    { key: "funding", label: "Funding" },
  ];

  return (
    <Screen
      back
      wide
      title={patient.fullName}
      aside={
        frequency === "monthly" ? (
          <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-[13px] font-medium text-accent-soft-foreground">
            Recurring
          </span>
        ) : null
      }
      subtitle={subtitle}
      action={
        <div className="flex items-center gap-2">
          <Button variant="secondary" className="h-11" onPress={() => setEditing(true)}>
            Edit details
          </Button>
          {toInvoice.length > 0 ? (
            <PendingButton
              variant="secondary"
              className="h-11 px-5"
              pending={action === "invoice"}
              isDisabled={busy && action !== "invoice"}
              pendingLabel="Creating…"
              onPress={() => void invoiceVisits()}
            >
              Create invoice ({countLabel(toInvoice.length, "visit")})
            </PendingButton>
          ) : null}
          <Button variant="primary" className="h-11 px-5" onPress={startNote}>
            {`New ${words.singular}`}
          </Button>
        </div>
      }
    >
      {/* Mounted only while open, so it always starts from the saved details. */}
      {editing ? <PatientDetailsDialog patient={patient} isOpen onOpenChange={setEditing} /> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <PatientFacts
          patient={patient}
          settings={settings}
          activeFundings={activeFundings}
          today={today}
          onEdit={() => setEditing(true)}
          onFunding={() => setTab("funding")}
        />
        <div className="flex min-w-0 flex-col gap-4">
          <div role="tablist" aria-label="Sections" className="flex gap-1 border-b border-border">
            {tabs.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`patient-tab-${key}`}
                aria-selected={tab === key}
                aria-controls="patient-tabpanel"
                onClick={() => setTab(key)}
                className={`-mb-px min-h-11 border-b-2 px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus ${
                  tab === key
                    ? "border-accent text-accent"
                    : "border-transparent text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id="patient-tabpanel"
            aria-labelledby={`patient-tab-${tab}`}
            className="flex min-w-0 flex-col gap-6"
          >
            {notesTab ? (
              <>
                {nextInvoice ? (
                  <div className="flex flex-col gap-0.5 rounded-2xl bg-accent-soft px-5 py-3.5 text-accent-soft-foreground">
                    <p className="text-sm font-semibold">{nextInvoice.title}</p>
                    {nextInvoice.detail === null ? null : (
                      <p className="text-sm">{nextInvoice.detail}</p>
                    )}
                  </div>
                ) : null}
                <section aria-labelledby="visits-heading" className="flex flex-col gap-3">
                  <h2 id="visits-heading" className="sr-only">
                    Visits
                  </h2>
                  {patientVisits.length === 0 ? (
                    <p className="text-sm text-muted">
                      No visits yet. Today's note will be the first.
                    </p>
                  ) : (
                    <ul
                      aria-label="Visits"
                      className="flex flex-col divide-y divide-separator rounded-2xl border border-border bg-surface"
                    >
                      {patientVisits.map((visit) => {
                        const locked = lockedFor(visit);
                        const isToday = visit.visitDate === today;
                        const date = isToday
                          ? formatTodayTitle(today)
                          : formatDayMonth(visit.visitDate, today);
                        const excerpt = noteExcerpt(visit.note, 90);
                        const shortened = isNoteShortened(visit.note, 90);
                        const expanded = shortened && expandedNotes.has(visit.id);
                        const summary = visitItemsSummary(
                          visitItems.filter((item) => item.visitId === visit.id),
                        );
                        return (
                          <li
                            key={visit.id}
                            aria-label={date}
                            className="flex flex-col gap-1.5 px-4 py-3.5"
                          >
                            <div className="flex min-h-8 items-center justify-between gap-2">
                              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                                <span className="font-semibold">{date}</span>
                                <span className="text-[13px] text-muted">
                                  {formatEdited(visit.noteEditedAt)}
                                </span>
                              </span>
                              <span className="flex items-center gap-2">
                                {locked ? (
                                  <span className="inline-flex items-center rounded-full bg-default px-2.5 py-0.5 text-[13px] font-medium text-muted">
                                    Locked
                                  </span>
                                ) : null}
                                <StatusTag status={statusOf(visit)} />
                                <VisitActions
                                  visit={visit}
                                  onEdit={() =>
                                    void navigate(`/patients/${patient.id}/note?visit=${visit.id}`)
                                  }
                                  onChangeDate={() => setRedating(visit)}
                                />
                              </span>
                            </div>
                            <p className="text-sm font-medium">
                              {noteTemplates.find((template) => template.id === visit.templateId)
                                ?.name ?? "Visit note"}
                            </p>
                            {excerpt === "" ? (
                              <p className="text-sm text-muted">No note.</p>
                            ) : expanded ? (
                              <p className="whitespace-pre-wrap text-sm">{visit.note}</p>
                            ) : (
                              <p className="line-clamp-2 text-sm">{excerpt}</p>
                            )}
                            {shortened ? (
                              <Button
                                variant="ghost"
                                className="-ml-3 h-11 self-start"
                                aria-expanded={expanded}
                                onPress={() => toggleNote(visit.id)}
                              >
                                {expanded ? "Show less" : "Show full note"}
                              </Button>
                            ) : null}
                            {summary === "" ? null : (
                              <p className="text-sm text-muted">{summary}</p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </>
            ) : null}

            {invoicesTab ? (
              patientInvoices.length === 0 ? (
                <p className="text-sm text-muted">No invoices yet. Create one from the visits.</p>
              ) : (
                <ul
                  aria-label="Invoices"
                  className="flex flex-col divide-y divide-separator rounded-2xl border border-border bg-surface"
                >
                  {patientInvoices.map((invoice) => {
                    const number = invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
                    const total = formatCad(
                      invoiceTotals(
                        lineItems.filter((line) => line.invoiceId === invoice.id),
                        invoice,
                      ).totalCents,
                    );
                    return (
                      <li key={invoice.id}>
                        <button
                          type="button"
                          aria-label={`${number}, ${total}`}
                          onClick={() => void navigate(`/invoices/${invoice.id}`)}
                          className="flex min-h-14 w-full items-center gap-4 px-4 py-2 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
                        >
                          <span className="w-28 text-sm text-muted tabular-nums">{number}</span>
                          <span className="flex-1 font-medium tabular-nums">{total}</span>
                          <StatusTag status={invoice.status} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : null}

            {fundingTab ? (
              <section aria-labelledby="billing-heading" className="flex flex-col gap-2">
                <h2 id="billing-heading" className="text-[15px] font-semibold text-muted">
                  Billing
                </h2>
                <div className="flex flex-col gap-2.5 rounded-2xl bg-surface px-5 py-4 shadow-surface">
                  {activeFundings.length === 0 ? (
                    <div className="flex flex-col gap-1">
                      <FundingChip variant="selfPay" label="Self-pay" />
                      <p className="text-sm text-muted">Invoices go to {patient.fullName}.</p>
                    </div>
                  ) : (
                    activeFundings.map(({ funding, type }) => {
                      const shown = type.details
                        .filter((detail) => detail.showOnInvoice)
                        .map((detail) => ({
                          label: detail.label,
                          value: (funding.detailValues[detail.id] ?? "").trim(),
                        }))
                        .find((detail) => detail.value !== "");
                      const period = formatFundingPeriod(funding.periodStart, funding.periodEnd);
                      const goesTo = type.recipientName.trim();
                      const line = [period, goesTo === "" ? null : `invoices go to ${goesTo}`]
                        .filter((part): part is string => part !== null)
                        .join(" \u00b7 ");
                      return (
                        <div
                          key={funding.id}
                          aria-label={type.name}
                          role="group"
                          className="flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <FundingChip variant="funding" label={type.name} />
                            <div className="-mr-3 flex items-center">
                              <Button
                                variant="ghost"
                                className="h-11"
                                aria-label={`Edit ${type.name}`}
                                onPress={() => setDialog({ funding })}
                              >
                                Edit
                              </Button>
                              <Button
                                variant="ghost"
                                className="h-11"
                                aria-label={`End ${type.name}`}
                                onPress={() => void endFunding(funding)}
                              >
                                End funding
                              </Button>
                            </div>
                          </div>
                          {shown ? (
                            <p className="text-[15px] [overflow-wrap:anywhere]">
                              {shown.label}{" "}
                              <span className="font-semibold tabular-nums">{shown.value}</span>
                            </p>
                          ) : null}
                          {line === "" ? null : (
                            <p className="text-sm text-muted">
                              {period === null
                                ? line.charAt(0).toUpperCase() + line.slice(1)
                                : line}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                  {endedFundings.map(({ funding, type }) => {
                    const endedOn = fundingEndedOn(funding, today);
                    return (
                      <div
                        key={funding.id}
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1"
                      >
                        <span className="text-sm text-muted">{type.name}</span>
                        <FundingChip
                          variant="ended"
                          label={endedOn ? `Ended ${formatDayMonthYear(endedOn)}` : "Ended"}
                        />
                      </div>
                    );
                  })}
                  <div className="-mx-5 flex items-center justify-between gap-3 border-t border-separator px-5 pt-1">
                    <span className="text-sm text-muted">
                      {activeFundings.length === 1
                        ? "No other funding. Self-pay applies if this one ends."
                        : activeFundings.length >= 2
                          ? "You pick who to bill on each invoice."
                          : null}
                    </span>
                    <Button
                      variant="ghost"
                      className="-mr-3 h-11"
                      onPress={() => setDialog({ funding: null })}
                    >
                      <Plus width={16} height={16} aria-hidden />
                      Add funding
                    </Button>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </div>
      {redating ? <VisitDateDialog visit={redating} onClose={() => setRedating(null)} /> : null}
      {dialog ? (
        <FundingDialog patient={patient} funding={dialog.funding} onClose={() => setDialog(null)} />
      ) : null}
    </Screen>
  );
}
