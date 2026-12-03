import { Button, Checkbox, Label } from "@heroui/react";
import {
  billingMonthFor,
  countLabel,
  formatCad,
  formatDayMonth,
  formatDayMonthYear,
  invoiceNumberLabel,
  localDateString,
  monthlyRun,
  nextDraftDate,
  personWords,
  resolvedPersonTerm,
  type MonthlyPayer,
} from "@kineo/shared";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "react-router";
import { Screen } from "../components/Screen";
import { StatusTag } from "../components/StatusTag";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const PAYER_LABELS: Record<Exclude<MonthlyPayer, "patient">, string> = {
  family: "Family",
  funder: "Agency",
};

const cardClass = "flex flex-1 flex-col gap-1 rounded-xl border border-border bg-surface p-4";

/**
 * Care homes: last month's invoices in one table. Opening it makes any drafts that are due
 * (safe to repeat), then lists them; ready drafts are ticked and "Send N ready" sends the
 * ticked ones one at a time. Nothing is sent until the person presses that button.
 */
export function MonthlyInvoices() {
  const store = useStore();
  const navigate = useNavigate();
  const { patients, visits, invoices, lineItems, profile, settings } = usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const today = localDateString(new Date());
  const monthly = settings.invoiceFrequency === "monthly";
  const month = monthly ? billingMonthFor(today, settings.draftDay) : null;

  useEffect(() => {
    if (started.current || !month) return;
    started.current = true;
    store.runMonthlyInvoices().catch((caught: unknown) => {
      notifyError(
        userMessage(caught) ??
          "The monthly drafts couldn't be made. Close this screen and try again.",
      );
    });
  }, [store, month]);

  // Which invoices haven't reached the server, as a stable string so React can compare it.
  const pendingKey = useSyncExternalStore(store.subscribe, () =>
    invoices
      .filter((invoice) => store.isInvoicePending(invoice.id))
      .map((invoice) => invoice.id)
      .join(","),
  );

  const run = useMemo(
    () =>
      month
        ? monthlyRun({
            month,
            invoices,
            lineItems,
            patients,
            visits,
            profile,
            pending: new Set(pendingKey === "" ? [] : pendingKey.split(",")),
          })
        : null,
    [month, invoices, lineItems, patients, visits, profile, pendingKey],
  );

  if (!month || !run) {
    return (
      <Screen back wide title="Monthly invoices">
        <section
          aria-label="No monthly drafts yet"
          className="flex flex-col items-center gap-3 px-6 py-10 text-center"
        >
          <h2 className="text-[15px] font-semibold">No monthly drafts yet</h2>
          <p className="text-sm text-muted">
            {monthly
              ? `The next drafts are made on ${formatDayMonth(nextDraftDate(today, settings.draftDay), today)}.`
              : "Monthly drafts are made when invoices are set to monthly in Settings."}
          </p>
          <Link
            to="/invoices"
            className="text-sm text-accent focus-visible:outline-2 focus-visible:outline-focus"
          >
            Go to invoices
          </Link>
        </section>
      </Screen>
    );
  }

  const monthName = MONTH_NAMES[month.month - 1] ?? "";
  const { rows, totals } = run;
  const drafts = rows.filter((row) => row.status === "draft").length;
  const ready = rows.filter(
    (row) => row.status === "draft" && row.problems.length === 0 && !unticked.has(row.invoiceId),
  );
  const range = `1–${formatDayMonthYear(month.end)}`;
  const payerLabel = (payer: MonthlyPayer) =>
    payer === "patient" ? words.Singular : PAYER_LABELS[payer];

  async function sendReady() {
    setSending(true);
    setError(null);
    let sent = 0;
    for (const row of ready) {
      const invoice = invoices.find((candidate) => candidate.id === row.invoiceId);
      const label = invoice
        ? invoiceNumberLabel(invoice, settings.invoiceNumberFormat)
        : "an invoice";
      try {
        await store.sendInvoice(row.invoiceId);
        sent += 1;
      } catch (caught) {
        const reason = userMessage(caught);
        if (reason === null) {
          setSending(false);
          throw caught;
        }
        setError(
          `${label} wasn't sent. ${reason} Open it to fix this, then send the rest.${sent > 0 ? ` ${countLabel(sent, "invoice")} sent before it.` : ""}`,
        );
        setSending(false);
        return;
      }
    }
    setSending(false);
    if (sent > 0) notify(`${countLabel(sent, "invoice")} sent`);
  }

  function toggle(invoiceId: string, checked: boolean) {
    setUnticked((current) => {
      const next = new Set(current);
      if (checked) next.delete(invoiceId);
      else next.add(invoiceId);
      return next;
    });
  }

  return (
    <Screen
      back
      wide
      title={`${monthName} invoices`}
      aside={
        <span className="inline-flex items-center rounded-full bg-accent-soft px-2.5 py-0.5 text-[13px] font-medium text-accent-soft-foreground">
          Recurring
        </span>
      }
      subtitle={`${countLabel(drafts, "draft")} · ${range} · nothing is sent until you send it`}
      action={
        ready.length > 0 || sending ? (
          <Button
            variant="primary"
            className="h-9"
            isDisabled={sending || ready.length === 0}
            onPress={() => void sendReady()}
          >
            {sending ? "Sending…" : `Send ${ready.length} ready`}
          </Button>
        ) : null
      }
    >
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <section
          aria-label={`Nothing to bill for ${monthName}`}
          className="flex flex-col items-center gap-2 px-6 py-10 text-center"
        >
          <h2 className="text-[15px] font-semibold">Nothing to bill for {monthName}</h2>
          <p className="text-sm text-muted">
            Add a monthly rate to a {words.singular}&apos;s details to include them.
          </p>
        </section>
      ) : (
        <>
          <div className="flex gap-4">
            <section aria-label="Ready to send" className={cardClass}>
              <p className="text-sm text-muted">Ready to send</p>
              <p className="text-3xl font-semibold tabular-nums">{totals.readyCount}</p>
              <p className="text-sm text-muted">{formatCad(totals.readyCents)}</p>
            </section>
            <section aria-label="Needs a detail" className={cardClass}>
              <p className="text-sm text-muted">Needs a detail</p>
              <p className="text-3xl font-semibold tabular-nums">{totals.needsDetailCount}</p>
              <p className="text-sm text-muted">{totals.firstProblem ?? "Nothing is missing"}</p>
            </section>
            <section aria-label="Total this month" className={cardClass}>
              <p className="text-sm text-muted">Total this month</p>
              <p className="text-3xl font-semibold tabular-nums">{totals.totalCount}</p>
              <p className="text-sm text-muted">{formatCad(totals.totalCents)}</p>
            </section>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <table
              aria-label={`${monthName} invoices`}
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-border bg-(--muted-fill) text-muted">
                  <th scope="col" className="w-12 px-4 py-2.5 font-medium">
                    <span className="sr-only">Send</span>
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {words.Singular}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Room
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Bill to
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Payer
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Days
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const blocked = row.problems.length > 0;
                  const sendable = row.status === "draft" && !blocked;
                  return (
                    <tr key={row.invoiceId} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3">
                        <Checkbox
                          isSelected={sendable && !unticked.has(row.invoiceId)}
                          isDisabled={!sendable || sending}
                          onChange={(checked) => toggle(row.invoiceId, checked)}
                        >
                          <Checkbox.Content className="flex flex-row items-center">
                            <Checkbox.Control>
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <Label className="sr-only">{`Send ${row.personName}`}</Label>
                          </Checkbox.Content>
                        </Checkbox>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{row.personName}</td>
                      <td className="px-4 py-3 text-muted">{row.room || "—"}</td>
                      <td className="px-4 py-3 text-foreground">{row.billToName}</td>
                      <td className="px-4 py-3 text-muted">{payerLabel(row.payer)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{row.days}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCad(row.amountCents)}
                      </td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <StatusTag status={blocked ? "error" : row.status} />
                          {blocked ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Fix details for ${row.personName}`}
                              onPress={() => void navigate(`/invoices/${row.invoiceId}`)}
                            >
                              Fix details
                            </Button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">Days are counted from admission and discharge dates.</p>
        </>
      )}
    </Screen>
  );
}
