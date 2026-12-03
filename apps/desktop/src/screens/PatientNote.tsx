import { Button } from "@heroui/react";
import {
  activeFundingsFor,
  countLabel,
  formatDayMonth,
  formatDayMonthYear,
  formatEdited,
  formatLastVisit,
  isNoteLocked,
  lastVisit,
  localDateString,
  noteExcerpt,
  noteWords,
  resolvedFieldGroups,
  uninvoicedVisits,
  visitItemsSummary,
  visitOnDate,
  type InvoiceStatus,
  type NoteTemplate,
  type Visit,
} from "@kineo/shared";
import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { NoteEditor } from "../components/NoteEditor";
import { PendingButton } from "../components/PendingButton";
import { Screen } from "../components/Screen";
import { StatusTag } from "../components/StatusTag";
import { notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

/** Newest visit first; same-day visits by when they were created. */
function newestFirst(a: Visit, b: Visit): number {
  if (a.visitDate !== b.visitDate) return a.visitDate < b.visitDate ? 1 : -1;
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

/** The template a new note starts in: the default, else the first, else none (a plain note). */
function startingTemplate(templates: readonly NoteTemplate[]): string | null {
  return (templates.find((template) => template.isDefault) ?? templates[0])?.id ?? null;
}

/**
 * Writing a note: the patient's header, the note card on the left, and on the right
 * the earlier visits (or the templates while the template menu is open). Reached from
 * "New note" on the patient page; `?visit=<id>` edits an existing visit instead.
 */
export function PatientNote() {
  const { patientId = "" } = useParams();
  const [params] = useSearchParams();
  const { patients, visits } = usePracticeData();
  const patient = patients.find((candidate) => candidate.id === patientId);
  if (!patient) return <Navigate to="/" replace />;
  const chosen = visits.find(
    (visit) => visit.id === params.get("visit") && visit.patientId === patient.id,
  );
  // Remount when another visit is chosen, so the card starts from that visit.
  return <NoteScreen key={chosen?.id ?? "new"} patientId={patient.id} chosen={chosen ?? null} />;
}

function NoteScreen({ patientId, chosen }: { patientId: string; chosen: Visit | null }) {
  const store = useStore();
  const navigate = useNavigate();
  const {
    patients,
    visits,
    invoices,
    fundingTypes,
    patientFundings,
    visitItems,
    settings,
    noteTemplates,
  } = usePracticeData();
  const patient = patients.find((candidate) => candidate.id === patientId);
  const templates = useMemo(
    () =>
      noteTemplates
        .filter((template) => template.archivedAt === null)
        .toSorted((a, b) => a.position - b.position),
    [noteTemplates],
  );
  const [templateId, setTemplateId] = useState<string | null>(() => {
    if (chosen) {
      return noteTemplates.some((template) => template.id === chosen.templateId)
        ? chosen.templateId
        : null;
    }
    return startingTemplate(templates);
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  if (!patient) return <Navigate to="/" replace />;

  const today = localDateString(new Date());
  const words = noteWords(settings.practiceType);
  const patientVisits = visits
    .filter((visit) => visit.patientId === patient.id)
    .toSorted(newestFirst);
  const toInvoice = uninvoicedVisits(patientVisits);
  const isNew = chosen === null && !visitOnDate(visits, patient.id, today);
  const showTemplates = menuOpen || (isNew && templates.length > 1);

  const groups = resolvedFieldGroups(settings);
  const stay = patient.profileDetails;
  const last = lastVisit(visits, patient.id);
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

  const activeFundings = activeFundingsFor(patient.id, patientFundings, today).flatMap(
    (funding) => {
      const type = fundingTypes.find((candidate) => candidate.id === funding.fundingTypeId);
      return type ? [{ funding, type }] : [];
    },
  );

  const statusOf = (visit: Visit): InvoiceStatus | "uninvoiced" =>
    visit.invoiceId === null
      ? "uninvoiced"
      : (invoices.find((invoice) => invoice.id === visit.invoiceId)?.status ?? "uninvoiced");

  async function createInvoice() {
    if (!patient) return;
    setCreating(true);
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
      setCreating(false);
    }
  }

  const toPatient = () => void navigate(`/patients/${patient.id}`);

  const invoiceAction =
    settings.invoiceFrequency === "monthly" ? (
      <Button
        variant="secondary"
        className="h-11 px-5"
        onPress={() => void navigate("/ready-to-invoice")}
      >
        Monthly invoice
      </Button>
    ) : toInvoice.length > 0 ? (
      <PendingButton
        variant="secondary"
        className="h-11 px-5"
        pending={creating}
        pendingLabel="Creating…"
        onPress={() => void createInvoice()}
      >
        {`Create invoice (${countLabel(toInvoice.length, "visit")})`}
      </PendingButton>
    ) : null;

  return (
    <Screen
      wide
      title={patient.fullName}
      eyebrow={
        <button
          type="button"
          aria-label={`Back to ${patient.fullName}`}
          onClick={toPatient}
          className="-my-2 -ml-1 flex min-h-8 items-center gap-1 rounded px-1 text-[13px] leading-[18px] text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span aria-hidden>←</span>
          {patient.fullName}
        </button>
      }
      aside={
        activeFundings.length === 0 ? (
          <FundingChip variant="selfPay" label="Self-pay" />
        ) : (
          <>
            {activeFundings.map(({ funding, type }) => (
              <FundingChip key={funding.id} variant="funding" label={type.name} />
            ))}
          </>
        )
      }
      subtitle={subtitle}
      action={invoiceAction}
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,772px)_240px]">
        <NoteEditor
          patient={patient}
          visit={chosen}
          templates={templates}
          noteWord={words.singular}
          templateId={templateId}
          onTemplateChange={setTemplateId}
          onMenuOpenChange={setMenuOpen}
          onDone={toPatient}
          onDiscard={toPatient}
        />
        {showTemplates ? (
          <section
            aria-labelledby="templates-heading"
            className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-separator px-4 py-3">
              <h2 id="templates-heading" className="text-sm font-semibold">
                Templates
              </h2>
              <Link
                to="/settings/note-templates"
                className="inline-flex min-h-8 items-center text-[13px] text-accent underline"
              >
                Edit in Settings
              </Link>
            </div>
            <ul className="flex flex-col divide-y divide-separator">
              {[
                ...templates.map((template) => ({
                  id: template.id as string | null,
                  name: template.name,
                  description: template.description,
                })),
                { id: null, name: "Blank note", description: "Free text" },
              ].map((option) => (
                <li key={option.id ?? "blank"}>
                  <button
                    type="button"
                    aria-pressed={templateId === option.id}
                    onClick={() => setTemplateId(option.id)}
                    className={`flex min-h-14 w-full flex-col items-start gap-0.5 px-4 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-focus ${
                      templateId === option.id ? "bg-accent-soft" : "hover:bg-(--subtle)"
                    }`}
                  >
                    <span
                      className={`text-sm font-medium ${templateId === option.id ? "text-accent-soft-foreground" : ""}`}
                    >
                      {option.name}
                    </span>
                    {option.description === "" ? null : (
                      <span className="text-xs text-muted">{option.description}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section
            aria-labelledby="earlier-heading"
            className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-separator px-4 py-3">
              <h2 id="earlier-heading" className="text-sm font-semibold">
                Earlier visits
              </h2>
              <span className="text-[13px] text-muted">{patientVisits.length}</span>
            </div>
            {patientVisits.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted">No visits yet.</p>
            ) : (
              <ul aria-label="Earlier visits" className="flex flex-col divide-y divide-separator">
                {patientVisits.map((visit) => {
                  const status = statusOf(visit);
                  const date =
                    visit.visitDate === today ? "Today" : formatDayMonth(visit.visitDate, today);
                  const excerpt = noteExcerpt(visit.note, 90);
                  const summary = visitItemsSummary(
                    visitItems.filter((item) => item.visitId === visit.id),
                  );
                  return (
                    <li key={visit.id}>
                      <Link
                        to={`/patients/${patient.id}/note?visit=${visit.id}`}
                        aria-label={`Edit note, ${date}`}
                        aria-current={chosen?.id === visit.id ? "true" : undefined}
                        className={`flex flex-col gap-1.5 px-4 py-3 focus-visible:outline-2 focus-visible:outline-focus ${
                          chosen?.id === visit.id ? "bg-accent-soft" : "hover:bg-(--subtle)"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">{date}</span>
                          <StatusTag status={status} />
                        </span>
                        <span className="line-clamp-3 text-[13px] leading-5">
                          {excerpt === "" ? "No note." : excerpt}
                        </span>
                        {summary === "" ? null : (
                          <span className="text-xs text-muted">{summary}</span>
                        )}
                        <span className="sr-only">
                          {`${formatEdited(visit.noteEditedAt)}${isNoteLocked(status === "uninvoiced" ? null : status) ? ", locked" : ""}`}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </Screen>
  );
}
