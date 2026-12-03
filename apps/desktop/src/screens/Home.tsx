import { Check, ChevronRight, Magnifier, Person } from "@gravity-ui/icons";
import { Button, SearchField } from "@heroui/react";
import {
  initials,
  countLabel,
  formatCad,
  formatDayMonth,
  homeGroups,
  invoiceTotals,
  lastVisit,
  localDateString,
  personWords,
  profileErrors,
  recentRows,
  resolvedPersonTerm,
  searchPatients,
} from "@kineo/shared";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { onPatientSearchFocusRequest } from "../components/searchFocus";
import { Screen } from "../components/Screen";
import type { NewPatientState } from "./NewPatient";
import { usePracticeData } from "../data/PracticeStoreProvider";

const longDate = new Intl.DateTimeFormat("en-CA", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Good morning", "Good afternoon" or "Good evening" for the hour of the day. */
function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

/** The first word of a full name, skipping a title such as "Dr."; "" when there is none. */
function firstName(fullName: string): string {
  return fullName.split(/\s+/).find((word) => word !== "" && !word.endsWith(".")) ?? "";
}

/** "9:12": the time of day an instant falls on, in the device's time zone. */
function timeOfDay(isoTimestamp: string): string {
  const at = new Date(isoTimestamp);
  return `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
}

/**
 * Home: find the person you're seeing (search, then Recent as a table), with what's
 * waiting beside it: visits ready to invoice, money waiting on payment and drafts.
 */
export function Home() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const { patients, visits, invoices, lineItems, profile, priceItems, settings } =
    usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));

  // The sidebar's search (or Ctrl/Cmd+K) lands here and focuses this field.
  useEffect(() => onPatientSearchFocusRequest(() => searchRef.current?.focus()), []);

  const now = new Date();
  const today = localDateString(now);
  const recent = useMemo(() => recentRows(patients, visits, today, 6), [patients, visits, today]);
  const matches = useMemo(() => searchPatients(patients, query), [patients, query]);
  const groups = useMemo(() => homeGroups(visits, invoices), [visits, invoices]);
  const waiting = useMemo(() => {
    const cutoff = Date.now() - 30 * DAY_MS;
    const totalCents = groups.waitingOnPayment.reduce(
      (sum, invoice) =>
        sum +
        invoiceTotals(
          lineItems.filter((line) => line.invoiceId === invoice.id),
          invoice,
        ).totalCents,
      0,
    );
    const overdue = groups.waitingOnPayment.filter(
      (invoice) => invoice.sentAt !== null && Date.parse(invoice.sentAt) < cutoff,
    ).length;
    return { totalCents, overdue };
  }, [groups, lineItems]);

  const readyVisits = groups.readyToInvoice.reduce((sum, group) => sum + group.visitIds.length, 0);
  const oldestReady = groups.readyToInvoice
    .map((group) => group.oldestVisitDate)
    .toSorted()
    .at(0);

  const searching = query.trim() !== "";
  const noPatients = patients.length === 0;

  function addPatient() {
    void navigate("/patients/new");
  }

  const missingBeforeSending = [
    ...(profileErrors(profile).length > 0
      ? [{ label: "Fill in your profile", path: "/settings/profile" }]
      : []),
    ...(priceItems.length === 0
      ? [{ label: "Add a price list item", path: "/settings/price-list" }]
      : []),
  ];

  const name = firstName(profile.fullName.value);
  const header = `${greeting(now.getHours())}${name ? `, ${name}` : ""}`;

  return (
    <Screen
      wide
      title={header}
      subtitle={longDate.format(now)}
      action={
        noPatients ? null : (
          <Button variant="secondary" className="h-9" onPress={addPatient}>
            New {words.singular}
          </Button>
        )
      }
    >
      <SearchField
        aria-label={`Search ${words.plural}`}
        value={query}
        onChange={setQuery}
        fullWidth
      >
        <SearchField.Group className="h-11">
          <SearchField.SearchIcon />
          <SearchField.Input
            ref={searchRef}
            placeholder={`Who are you seeing today? Search ${words.plural}`}
          />
          <SearchField.ClearButton aria-label="Clear search" />
        </SearchField.Group>
      </SearchField>

      {searching ? (
        matches.length > 0 ? (
          <ul aria-label={`Matching ${words.plural}`} className="flex flex-col gap-1">
            {matches.map((patient) => (
              <li key={patient.id}>
                <button
                  type="button"
                  onClick={() => void navigate(`/patients/${patient.id}`)}
                  className="flex min-h-11 w-full flex-col justify-center rounded-lg bg-surface px-4 py-2 text-left hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <span className="font-medium">{patient.fullName}</span>
                  {patient.reasonForVisit ? (
                    <span className="text-sm text-muted">{patient.reasonForVisit}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface px-6 py-10 text-center">
            <span
              aria-hidden
              className="flex size-10 items-center justify-center rounded-full bg-default text-muted"
            >
              <Magnifier width={18} height={18} />
            </span>
            <p className="font-medium">
              No {words.plural} match “{query.trim()}”.
            </p>
            <p className="text-sm text-muted">
              Check the spelling, or add them now if they're new.
            </p>
            <div className="flex gap-2">
              <Button variant="ghost" className="h-9" onPress={() => setQuery("")}>
                Show all {words.plural}
              </Button>
              <Button
                variant="secondary"
                className="h-9"
                onPress={() =>
                  void navigate("/patients/new", {
                    state: { name: query.trim() } satisfies NewPatientState,
                  })
                }
              >
                Add “{query.trim()}” as a new {words.singular}
              </Button>
            </div>
          </div>
        )
      ) : noPatients ? (
        <section
          aria-label={`No ${words.plural} yet`}
          className="flex flex-col items-center gap-4 px-6 py-10 text-center"
        >
          <span
            aria-hidden
            className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground"
          >
            <Person width={20} height={20} />
          </span>
          <div className="flex flex-col gap-1">
            <h2 className="text-[15px] font-semibold">No {words.plural} yet</h2>
            <p className="text-sm text-muted">Add your first {words.singular} to start a note.</p>
          </div>
          <Button variant="primary" className="h-9" onPress={addPatient}>
            Add {words.singular}
          </Button>
          {missingBeforeSending.length > 0 ? (
            <p className="text-sm text-muted">
              Before you send an invoice:{" "}
              {missingBeforeSending.map(({ label, path }, index) => (
                <span key={path}>
                  {index > 0 ? " · " : null}
                  <button
                    type="button"
                    onClick={() => void navigate(path)}
                    className="font-medium text-link underline focus-visible:outline-2 focus-visible:outline-focus"
                  >
                    {label}
                  </button>
                </span>
              ))}
            </p>
          ) : null}
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
          <section aria-label={`Recent ${words.plural}`}>
            <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-lg border border-border bg-surface text-left text-sm">
              <thead className="bg-default text-[13px] text-muted">
                <tr>
                  <th scope="col" className="h-9 px-4 font-normal">
                    Recent
                  </th>
                  <th scope="col" className="h-9 px-4 font-normal">
                    Last visit
                  </th>
                  <th scope="col" className="h-9 px-4 font-normal">
                    Reason for visit
                  </th>
                  <th scope="col" className="h-9 px-4 font-normal">
                    Today's note
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map(({ patient }) => {
                  const last = lastVisit(visits, patient.id);
                  const todays = visits.find(
                    (visit) => visit.patientId === patient.id && visit.visitDate === today,
                  );
                  const cell = "h-10 border-t border-border px-4";
                  return (
                    <tr
                      key={patient.id}
                      onClick={() => void navigate(`/patients/${patient.id}`)}
                      className="cursor-pointer hover:bg-surface-hover"
                    >
                      <td className={cell}>
                        <Link
                          to={`/patients/${patient.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="flex items-center gap-2 font-medium focus-visible:outline-2 focus-visible:outline-focus"
                        >
                          <span
                            aria-hidden
                            className="flex size-6 flex-none items-center justify-center rounded-full bg-default text-[10px] font-medium text-muted"
                          >
                            {initials(patient.fullName)}
                          </span>
                          {patient.fullName}
                        </Link>
                      </td>
                      <td className={`${cell} text-muted tabular-nums`}>
                        {last
                          ? last.visitDate === today
                            ? "Today"
                            : formatDayMonth(last.visitDate, today)
                          : "No visits yet"}
                      </td>
                      <td className={`${cell} text-muted`}>{patient.reasonForVisit || "—"}</td>
                      <td className={`${cell} text-muted tabular-nums`}>
                        {todays ? `Saved ${timeOfDay(todays.noteEditedAt)}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section aria-labelledby="todo-heading" className="flex flex-col gap-3">
            <h2 id="todo-heading" className="text-[13px] font-medium text-muted">
              To do
            </h2>
            {groups.allCaughtUp ? (
              <div className="flex flex-col items-center gap-1 rounded-lg border border-border bg-surface px-4 py-6 text-center">
                <span
                  aria-hidden
                  className="mb-2 flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-soft-foreground"
                >
                  <Check width={18} height={18} />
                </span>
                <p className="font-medium">You're all caught up</p>
                <p className="text-sm text-muted">Nothing to invoice or chase right now.</p>
              </div>
            ) : (
              <>
                <TodoCard
                  label="Ready to invoice"
                  to="/ready-to-invoice"
                  value={countLabel(readyVisits, "visit")}
                  detail={
                    oldestReady
                      ? `${countLabel(groups.readyToInvoice.length, words.singular, words.plural)} · oldest ${formatDayMonth(oldestReady, today)}`
                      : "Nothing to invoice"
                  }
                  extra={
                    readyVisits > 0 ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="relative z-10 mt-1 h-8 self-start"
                        onPress={() => void navigate("/ready-to-invoice")}
                      >
                        Review visits
                      </Button>
                    ) : null
                  }
                />
                <TodoCard
                  label="Waiting on payment"
                  to="/invoices"
                  value={formatCad(waiting.totalCents)}
                  detail={`${countLabel(groups.waitingOnPayment.length, "invoice")} · ${waiting.overdue} over 30 days`}
                />
                <TodoCard
                  label="Drafts"
                  to="/invoices"
                  value={String(groups.notSentYet.length)}
                  detail="Not sent yet"
                />
              </>
            )}
          </section>
        </div>
      )}
    </Screen>
  );
}

/** A to-do card: its label is the link, stretched over the whole card. */
function TodoCard({
  label,
  to,
  value,
  detail,
  extra,
}: {
  label: string;
  to: string;
  value: string;
  detail: string;
  extra?: ReactNode;
}) {
  return (
    <div className="relative flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 hover:bg-surface-hover">
      <Link
        to={to}
        className="flex items-center justify-between text-sm font-medium after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-focus"
      >
        {label}
        <ChevronRight width={14} height={14} aria-hidden className="text-muted" />
      </Link>
      <p className="text-[28px] leading-9 font-semibold tabular-nums">{value}</p>
      <p className="text-sm text-muted">{detail}</p>
      {extra}
    </div>
  );
}
