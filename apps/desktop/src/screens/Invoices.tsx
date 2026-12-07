import { FileText } from "@gravity-ui/icons";
import { Button, SearchField } from "@heroui/react";
import { statusTagFor, statusTags } from "@kineo/tokens";
import {
  countLabel,
  formatCad,
  formatDayMonth,
  initialInvoiceGroup,
  invoiceGroupPill,
  invoiceGroups,
  invoiceNumberLabel,
  invoiceTotals,
  localDateString,
  parseInvoiceGroup,
  personWords,
  resolvedBillTo,
  resolvedPersonTerm,
  todoCounts,
  type Invoice,
  type InvoiceGroupKey,
} from "@kineo/shared";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { Screen } from "../components/Screen";
import { StatusTag } from "../components/StatusTag";
import { usePracticeData } from "../data/PracticeStoreProvider";

/** What an empty group says. */
const EMPTY: Record<InvoiceGroupKey, { title: string; body: string }> = {
  notSent: { title: "Nothing to send", body: "Invoices you haven't sent yet show up here." },
  waiting: {
    title: "You're all caught up",
    body: "Sent invoices waiting on payment show up here.",
  },
  paid: { title: "No paid invoices yet", body: "Invoices you mark paid show up here." },
  cancelled: {
    title: "No cancelled invoices",
    body: "Invoices you cancel stay here as a record.",
  },
};

/** "21 Oct – 21 Nov · 6 visits", "25 Nov · 1 visit", or "No visits". */
function visitsLabel(dates: readonly string[], today: string): string {
  if (dates.length === 0) return "No visits";
  const sorted = dates.toSorted();
  const first = sorted[0] ?? "";
  const last = sorted[sorted.length - 1] ?? "";
  const range =
    first === last
      ? formatDayMonth(first, today)
      : `${formatDayMonth(first)} – ${formatDayMonth(last, today)}`;
  return `${range} · ${countLabel(dates.length, "visit")}`;
}

/** The day an invoice was sent, as "24 Nov"; blank for a draft. */
function sentLabel(invoice: Invoice, today: string): string {
  if (invoice.status === "draft" || invoice.sentAt === null) return "";
  return formatDayMonth(localDateString(new Date(invoice.sentAt)), today);
}

/**
 * Invoices in four groups, picked with pills: Not sent yet, Waiting on payment, Paid
 * and Cancelled, each with its count, newest first. The group shown is kept in the address
 * (`?group=waiting`), so Home's Waiting on payment card can open that one. A search box
 * narrows the shown group by number or name.
 */
export function Invoices() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const { invoices, patients, lineItems, settings, visits } = usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));

  const today = localDateString(new Date());
  const groups = useMemo(() => invoiceGroups(invoices), [invoices]);
  const readyVisits = useMemo(() => todoCounts(visits, invoices).readyVisits, [visits, invoices]);
  const rows = useMemo(() => {
    const byId = new Map(patients.map((patient) => [patient.id, patient]));
    return new Map(
      invoices.map((invoice) => {
        const patient = byId.get(invoice.patientId) ?? null;
        const totalCents = invoiceTotals(
          lineItems.filter((line) => line.invoiceId === invoice.id),
          invoice,
        ).totalCents;
        const visitDates =
          invoice.status === "cancelled"
            ? (invoice.cancelledVisitDates ?? [])
            : visits.filter((visit) => visit.invoiceId === invoice.id).map((v) => v.visitDate);
        const billTo = resolvedBillTo(invoice, patient);
        return [
          invoice.id,
          {
            invoice,
            number: invoiceNumberLabel(invoice, settings.invoiceNumberFormat),
            patientName: patient?.fullName ?? "Unknown patient",
            billTo: billTo.kind === "funding" ? billTo.fundingName : null,
            visitDates,
            totalCents,
            total: formatCad(totalCents),
          },
        ] as const;
      }),
    );
  }, [invoices, patients, lineItems, visits, settings.invoiceNumberFormat]);

  const summary = useMemo(() => {
    const year = today.slice(0, 4);
    let waitingCents = 0;
    let paidCents = 0;
    for (const row of rows.values()) {
      if (row.invoice.status === "sent") waitingCents += row.totalCents;
      if (
        row.invoice.status === "paid" &&
        row.invoice.paidAt !== null &&
        localDateString(new Date(row.invoice.paidAt)).slice(0, 4) === year
      ) {
        paidCents += row.totalCents;
      }
    }
    return `${formatCad(waitingCents)} waiting on payment · ${formatCad(paidCents)} paid this year`;
  }, [rows, today]);

  if (invoices.length === 0) {
    return (
      <Screen wide title="Invoices">
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <FileText aria-hidden width={20} height={20} className="mx-auto mb-3 text-muted" />
          <p className="font-medium">No invoices yet</p>
          <p className="text-sm text-muted">
            Invoice a {words.singular}'s visits from their page and they'll show up here.
          </p>
          {readyVisits > 0 ? (
            <Button
              variant="ghost"
              className="mt-2 min-h-11"
              onPress={() => void navigate("/ready-to-invoice")}
            >
              Open Ready to invoice
            </Button>
          ) : null}
        </div>
      </Screen>
    );
  }

  const shownKey = initialInvoiceGroup(groups, parseInvoiceGroup(searchParams.get("group")));
  const shown = groups.find((group) => group.key === shownKey);
  const groupRows = (shown?.invoices ?? []).flatMap((invoice) => rows.get(invoice.id) ?? []);
  const needle = query.trim().toLowerCase();
  const shownRows =
    needle === ""
      ? groupRows
      : groupRows.filter(
          (row) =>
            row.number.toLowerCase().includes(needle) ||
            row.patientName.toLowerCase().includes(needle),
        );
  const shownCents = shownRows.reduce((sum, row) => sum + row.totalCents, 0);

  const action = (
    <>
      {settings.invoiceFrequency === "monthly" ? (
        <Button variant="ghost" className="h-9" onPress={() => void navigate("/invoices/monthly")}>
          Monthly invoices
        </Button>
      ) : null}
      <Button variant="primary" className="h-9" onPress={() => void navigate("/ready-to-invoice")}>
        Create invoice
      </Button>
    </>
  );

  return (
    <Screen wide title="Invoices" subtitle={summary} action={action}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Show invoices" className="flex flex-wrap gap-2">
          {groups.map((group) => {
            const pill = invoiceGroupPill(group);
            const selected = group.key === shownKey;
            return (
              <button
                key={group.key}
                type="button"
                aria-pressed={selected}
                aria-label={pill.accessibilityLabel}
                onClick={() => setSearchParams({ group: group.key }, { replace: true })}
                className={`flex h-9 items-center rounded-full px-4 text-sm font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  selected
                    ? "border border-accent bg-accent-soft text-accent-soft-foreground"
                    : "border border-border bg-surface hover:bg-(--muted-fill)"
                }`}
              >
                {pill.text}
              </button>
            );
          })}
        </div>
        <SearchField
          aria-label={`Search by number or ${words.singular}`}
          value={query}
          onChange={setQuery}
          className="w-72"
        >
          <SearchField.Group className="h-9">
            <SearchField.SearchIcon />
            <SearchField.Input
              placeholder={`Number or ${words.singular}`}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            <SearchField.ClearButton aria-label="Clear search" />
          </SearchField.Group>
        </SearchField>
      </div>

      {groupRows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <p className="font-medium">{EMPTY[shownKey].title}</p>
          <p className="text-sm text-muted">{EMPTY[shownKey].body}</p>
        </div>
      ) : shownRows.length === 0 ? (
        <p className="py-6 text-sm text-muted">No invoices match “{query.trim()}”</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <table
            aria-label={`Invoices: ${shown?.label ?? ""}`}
            className="w-full border-collapse text-left text-sm"
          >
            <thead>
              <tr className="border-b border-border bg-(--muted-fill) text-muted">
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Number
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {words.Singular}
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Bill to
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Visits
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Sent
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  Total
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => (
                <tr
                  key={row.invoice.id}
                  onClick={() => void navigate(`/invoices/${row.invoice.id}`)}
                  className="cursor-pointer border-b border-border last:border-b-0 hover:bg-(--muted-fill)"
                >
                  <td className="px-4 py-3 tabular-nums">
                    <button
                      type="button"
                      aria-label={`${row.number}, ${row.patientName}, ${row.total}, ${statusTags[statusTagFor(row.invoice.status)].label}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void navigate(`/invoices/${row.invoice.id}`);
                      }}
                      className="font-medium text-foreground focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      {row.number}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-medium">{row.patientName}</td>
                  <td className="px-4 py-3">
                    {row.billTo === null ? (
                      <FundingChip variant="selfPay" label="Self-pay" />
                    ) : (
                      <FundingChip variant="funding" label={row.billTo} />
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted tabular-nums">
                    {visitsLabel(row.visitDates, today)}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{sentLabel(row.invoice, today)}</td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">{row.total}</td>
                  <td className="px-4 py-3">
                    <StatusTag status={row.invoice.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {shownRows.length > 0 ? (
        <div className="flex items-center justify-between text-sm">
          <p className="font-medium tabular-nums">
            {countLabel(shownRows.length, "invoice")} · {formatCad(shownCents)}
          </p>
          <p className="text-xs text-muted">Newest first</p>
        </div>
      ) : null}
    </Screen>
  );
}
