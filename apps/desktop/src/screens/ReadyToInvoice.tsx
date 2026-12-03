import { Button } from "@heroui/react";
import {
  countLabel,
  defaultBillTo,
  formatCad,
  formatDayMonth,
  lineTotalCents,
  localDateString,
  personWords,
  readyPatients,
  resolvedPersonTerm,
  uninvoicedVisitsFor,
} from "@kineo/shared";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { ReadyToInvoiceIcon } from "../components/icons";
import { Screen } from "../components/Screen";
import { usePracticeData } from "../data/PracticeStoreProvider";

/**
 * Ready to invoice: the people with visits not on an invoice yet, the one waiting
 * longest first, with who they bill, the dates and what the visits add up to. Create
 * invoice opens their page, where the draft is started.
 */
export function ReadyToInvoice() {
  const navigate = useNavigate();
  const { patients, visits, visitItems, patientFundings, fundingTypes, settings } =
    usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const today = localDateString(new Date());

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
          today,
        });
        return {
          patient,
          visitCount,
          amountCents,
          billTo: billTo.kind === "funding" ? billTo.fundingName : null,
          dates:
            first === undefined || last === undefined
              ? ""
              : first === last
                ? formatDayMonth(first, today)
                : `${formatDayMonth(first)} – ${formatDayMonth(last, today)}`,
        };
      }),
    [patients, visits, visitItems, patientFundings, fundingTypes, today],
  );
  const totalVisits = rows.reduce((sum, row) => sum + row.visitCount, 0);
  const subtitle =
    rows.length === 0
      ? null
      : `${countLabel(totalVisits, "visit")} not on an invoice yet, from ${countLabel(rows.length, words.singular)}`;

  return (
    <Screen wide title="Ready to invoice" subtitle={subtitle}>
      {rows.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <p className="font-medium">You're all caught up</p>
          <p className="text-sm text-muted">Every visit is on an invoice.</p>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <table
              aria-label={`${words.Plural} ready to invoice`}
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-border bg-(--muted-fill) text-muted">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {words.Singular}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Bill to
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Visits
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Dates
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.patient.id}
                    onClick={() => void navigate(`/patients/${row.patient.id}`)}
                    className="cursor-pointer border-b border-border last:border-b-0 hover:bg-(--muted-fill)"
                  >
                    <td className="px-4 py-3 font-medium">{row.patient.fullName}</td>
                    <td className="px-4 py-3">
                      {row.billTo === null ? (
                        <FundingChip variant="selfPay" label="Self-pay" />
                      ) : (
                        <FundingChip variant="funding" label={row.billTo} />
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {row.visitCount}
                    </td>
                    <td className="px-4 py-3 text-muted tabular-nums">{row.dates}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {row.amountCents > 0 ? formatCad(row.amountCents) : <span>—</span>}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Create invoice for ${row.patient.fullName}, ${countLabel(row.visitCount, "visit")}`}
                        onPress={() => void navigate(`/patients/${row.patient.id}`)}
                      >
                        Create invoice
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex items-center gap-3 rounded-xl bg-(--muted-fill) px-4 py-3 text-sm text-muted">
            <ReadyToInvoiceIcon />A visit lands here once its note is saved. Invoices only show
            dates and services, never note text.
          </p>
        </>
      )}
    </Screen>
  );
}
