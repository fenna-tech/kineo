import { Magnifier, Person } from "@gravity-ui/icons";
import { Button, SearchField } from "@heroui/react";
import {
  activeFundingsFor,
  countLabel,
  familyContact,
  formatDayMonth,
  formatDayMonthYear,
  formatPhone,
  initials,
  isDischarged,
  lastVisit,
  localDateString,
  nextDraftDate,
  patientColumns,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  searchPatients,
  type Patient,
  type PatientColumn,
} from "@kineo/shared";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { Screen } from "../components/Screen";
import { usePracticeData } from "../data/PracticeStoreProvider";

type StatusFilter = "current" | "discharged" | "all";

const STATUS_FILTERS: readonly { key: StatusFilter; label: string }[] = [
  { key: "current", label: "Current" },
  { key: "discharged", label: "Discharged" },
  { key: "all", label: "All" },
];

const HEADINGS: Record<PatientColumn, string> = {
  name: "Name",
  lastVisit: "Last visit",
  reason: "Reason for visit",
  contact: "Phone or email",
  funding: "Funding",
  room: "Room",
  wing: "Wing",
  admitted: "Admitted",
  fundingSource: "Funding source",
  family: "Family or POA",
  nextInvoice: "Next invoice",
};

const selectClass =
  "h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-focus";

const dash = <span className="text-muted">—</span>;

/** The patients list: search, a Current/Discharged/All filter and one row per person. */
export function Patients() {
  const navigate = useNavigate();
  const { patients, visits, patientFundings, fundingTypes, settings } = usePracticeData();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("current");
  const [wing, setWing] = useState("");
  const [funding, setFunding] = useState("");

  const today = localDateString(new Date());
  const words = personWords(resolvedPersonTerm(settings));
  const groups = resolvedFieldGroups(settings);
  const columns = patientColumns(groups, settings.invoiceFrequency);
  const hasRoom = groups.includes("room");
  const hasFundingSource = groups.includes("funding_source");

  const wings = useMemo(
    () => distinct(patients.map((patient) => patient.profileDetails.wing)),
    [patients],
  );
  const fundingSources = useMemo(
    () => distinct(patients.map((patient) => patient.profileDetails.fundingSource)),
    [patients],
  );

  const lastVisits = useMemo(() => {
    const byPatient = new Map<string, string>();
    for (const patient of patients) {
      const last = lastVisit(visits, patient.id);
      if (last) byPatient.set(patient.id, last.visitDate);
    }
    return byPatient;
  }, [patients, visits]);

  const rows = useMemo(() => {
    const trimmed = query.trim();
    let matched: Patient[] = patients;
    if (trimmed !== "") {
      const byName = new Set(searchPatients(patients, trimmed).map((patient) => patient.id));
      const room = trimmed.toLowerCase();
      matched = patients.filter(
        (patient) =>
          byName.has(patient.id) ||
          (hasRoom && (patient.profileDetails.room ?? "").toLowerCase().includes(room)),
      );
    }
    const filtered = matched.filter((patient) => {
      const discharged = isDischarged(patient, today);
      if (status === "current" && discharged) return false;
      if (status === "discharged" && !discharged) return false;
      if (wing !== "" && patient.profileDetails.wing !== wing) return false;
      if (funding !== "" && patient.profileDetails.fundingSource !== funding) return false;
      return true;
    });
    return filtered.toSorted((a, b) => {
      if (columns.includes("lastVisit")) {
        const aDay = lastVisits.get(a.id) ?? "";
        const bDay = lastVisits.get(b.id) ?? "";
        if (aDay !== bDay) return aDay < bDay ? 1 : -1;
      }
      return a.fullName.localeCompare(b.fullName, "en-CA") || a.id.localeCompare(b.id);
    });
  }, [patients, query, status, wing, funding, today, hasRoom, columns, lastVisits]);

  function open(patient: Patient) {
    void navigate(`/patients/${patient.id}`);
  }

  function cell(patient: Patient, column: PatientColumn) {
    const details = patient.profileDetails;
    switch (column) {
      case "name":
        return (
          <span className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-7 flex-none items-center justify-center rounded-full bg-(--muted-fill) text-xs text-muted"
            >
              {initials(patient.fullName)}
            </span>
            <a
              href={`/patients/${patient.id}`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                open(patient);
              }}
              className="font-medium text-foreground focus-visible:outline-2 focus-visible:outline-focus"
            >
              {patient.fullName}
            </a>
          </span>
        );
      case "lastVisit": {
        const day = lastVisits.get(patient.id);
        if (!day) return dash;
        return day === today ? "Today" : formatDayMonth(day, today);
      }
      case "reason":
        return patient.reasonForVisit?.trim() || dash;
      case "contact":
        return (patient.phone && formatPhone(patient.phone)) || patient.email || dash;
      case "funding": {
        const active = activeFundingsFor(patient.id, patientFundings, today)
          .map((item) => fundingTypes.find((type) => type.id === item.fundingTypeId))
          .find((type) => type !== undefined);
        return active ? (
          <FundingChip variant="funding" label={active.name} />
        ) : (
          <FundingChip variant="selfPay" label="Self-pay" />
        );
      }
      case "room":
        return details.room || dash;
      case "wing":
        return details.wing || dash;
      case "admitted":
        return details.admittedOn ? formatDayMonthYear(details.admittedOn) : dash;
      case "fundingSource":
        return details.fundingSource ? (
          <FundingChip variant="funding" label={details.fundingSource} />
        ) : (
          dash
        );
      case "family": {
        const contact = familyContact(patient);
        return contact ? contact.name : dash;
      }
      case "nextInvoice":
      default:
        return isDischarged(patient, today)
          ? dash
          : formatDayMonth(nextDraftDate(today, settings.draftDay), today);
    }
  }

  const searching = query.trim() !== "";
  const noPeople = patients.length === 0;
  const newLabel = `New ${words.singular}`;
  const newButton = (
    <Button variant="primary" className="h-9" onPress={() => void navigate("/patients/new")}>
      {newLabel}
    </Button>
  );

  return (
    <Screen
      wide
      title={words.Plural}
      subtitle={countLabel(patients.length, words.singular)}
      action={noPeople ? null : newButton}
    >
      {noPeople ? (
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
          <div className="flex max-w-sm flex-col gap-1">
            <h2 className="text-[15px] font-semibold">No {words.plural} yet</h2>
            <p className="text-sm text-muted">
              Add your first {words.singular} to start a note. Everything in Kineō starts with a{" "}
              {words.singular}: notes, funding and invoices.
            </p>
          </div>
          {newButton}
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <SearchField
              aria-label={`Search ${words.plural}`}
              value={query}
              onChange={setQuery}
              className="w-72"
            >
              <SearchField.Group className="h-9">
                <SearchField.SearchIcon />
                <SearchField.Input
                  placeholder={hasRoom ? "Search by name or room" : "Search by name"}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
                <SearchField.ClearButton aria-label="Clear search" />
              </SearchField.Group>
            </SearchField>
            <div role="group" aria-label={`Show ${words.plural}`} className="flex gap-1">
              {STATUS_FILTERS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={status === item.key}
                  onClick={() => setStatus(item.key)}
                  className={`h-9 rounded-lg px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus ${
                    status === item.key
                      ? "bg-surface font-medium text-foreground"
                      : "text-muted hover:bg-(--muted-fill)"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {hasRoom && wings.length > 0 ? (
              <select
                aria-label="Wing"
                value={wing}
                onChange={(event) => setWing(event.target.value)}
                className={selectClass}
              >
                <option value="">Wing: any</option>
                {wings.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            ) : null}
            {hasFundingSource && fundingSources.length > 0 ? (
              <select
                aria-label="Funding"
                value={funding}
                onChange={(event) => setFunding(event.target.value)}
                className={selectClass}
              >
                <option value="">Funding: any</option>
                {fundingSources.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface px-6 py-10 text-center">
              <span
                aria-hidden
                className="flex size-10 items-center justify-center rounded-full bg-default text-muted"
              >
                <Magnifier width={18} height={18} />
              </span>
              <p className="font-medium">
                {searching
                  ? `No ${words.plural} match “${query.trim()}”`
                  : status === "discharged"
                    ? `No discharged ${words.plural}`
                    : `No ${words.plural} match these filters`}
              </p>
              <p className="max-w-sm text-sm text-muted">
                {searching
                  ? `Check the spelling, or add them now if they're new.`
                  : `Try a different filter to see more.`}
              </p>
              <div className="flex gap-2">
                {searching ? (
                  <Button variant="ghost" className="h-9" onPress={() => setQuery("")}>
                    Show all {words.plural}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-surface">
              <table aria-label={words.Plural} className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-(--muted-fill) text-muted">
                    {columns.map((column) => (
                      <th key={column} scope="col" className="px-4 py-2.5 font-medium">
                        {column === "name" ? words.Singular : HEADINGS[column]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((patient) => (
                    <tr
                      key={patient.id}
                      onClick={() => open(patient)}
                      className="cursor-pointer border-b border-border last:border-b-0 hover:bg-(--muted-fill)"
                    >
                      {columns.map((column) => (
                        <td key={column} className="px-4 py-3 text-muted first:text-foreground">
                          {cell(patient, column)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted">
            Showing {rows.length} of {patients.length}
          </p>
        </>
      )}
    </Screen>
  );
}

function distinct(values: readonly (string | undefined)[]): string[] {
  const set = new Set(values.filter((value): value is string => !!value && value.trim() !== ""));
  return [...set].toSorted((a, b) => a.localeCompare(b, "en-CA"));
}
