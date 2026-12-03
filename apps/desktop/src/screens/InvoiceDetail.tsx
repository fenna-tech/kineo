import { Lock } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";
import {
  billToSummary,
  formatCad,
  formatDayMonth,
  invoiceNumberLabel,
  invoiceTaxLabel,
  invoiceTotals,
  invoiceVisitDates,
  localDateString,
  resolvedBillTo,
  type Invoice,
} from "@kineo/shared";
import { useState } from "react";
import { FundingChip } from "../components/FundingChip";
import { PendingButton } from "../components/PendingButton";
import { Screen } from "../components/Screen";
import { StatusTag } from "../components/StatusTag";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import { InvoiceFrame } from "../invoice/InvoiceFrame";
import { downloadInvoicePdf, useClearPrintedInvoice } from "../invoice/printInvoice";
import { useInvoiceHtml } from "../invoice/useInvoiceHtml";

/** Runs a change, turning a refused one into an error toast that says what to do. */
function attempt(change: () => Promise<unknown>): void {
  change().catch((caught: unknown) => {
    const message = userMessage(caught);
    if (message === null) throw caught;
    notifyError(message);
  });
}

const DAY_MS = 86_400_000;

/** Whole days from one local date to another, never negative. */
function daysBetween(from: string, to: string): number {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS));
}

/**
 * A sent, paid or cancelled invoice. The header holds its tag, who it's for and when it
 * was sent (paid, or cancelled), with Record payment and Cancel invoice while it's
 * waiting. Cards on the left show the total, Bill to, visits and tax; the invoice itself
 * sits beside them, as the patient received it (marked Cancelled once cancelled), with
 * Download PDF to send it again.
 */
export function InvoiceDetail({ invoice }: { invoice: Invoice }) {
  const store = useStore();
  const { patients, visits, lineItems, settings } = usePracticeData();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [recording, setRecording] = useState(false);
  const [unpaying, setUnpaying] = useState(false);
  const [unpaidOpen, setUnpaidOpen] = useState(false);
  const [unpaidError, setUnpaidError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const html = useInvoiceHtml(invoice);
  useClearPrintedInvoice();

  const today = localDateString(new Date());
  const lines = lineItems.filter((line) => line.invoiceId === invoice.id);
  const totals = invoiceTotals(lines, invoice);
  const number = invoiceNumberLabel(invoice, settings.invoiceNumberFormat);
  const patient = patients.find((candidate) => candidate.id === invoice.patientId);
  const patientName = patient?.fullName ?? "Unknown patient";
  const billTo = resolvedBillTo(invoice, patient ?? null);
  const sentDay = invoice.sentAt ? localDateString(new Date(invoice.sentAt)) : null;
  const event =
    invoice.status === "cancelled" && invoice.cancelledAt
      ? { word: "Cancelled", at: invoice.cancelledAt }
      : invoice.status === "paid" && invoice.paidAt
        ? { word: "Paid", at: invoice.paidAt }
        : sentDay && invoice.sentAt
          ? { word: "Sent", at: invoice.sentAt }
          : null;
  const eventDay = event ? localDateString(new Date(event.at)) : null;
  const subtitle =
    event && eventDay
      ? `${patientName} · ${event.word} ${formatDayMonth(eventDay, today)}`
      : patientName;
  const waitingDays = invoice.status === "sent" && sentDay ? daysBetween(sentDay, today) : null;
  const card = "flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4";

  async function recordPayment() {
    if (recording) return;
    setRecording(true);
    try {
      await store.recordPayment(invoice.id);
      // Undo moves it back to sent (unpaid), even after leaving this screen.
      notify("Marked paid", () => attempt(() => store.undoPayment(invoice.id)));
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setRecording(false);
    }
  }

  async function markUnpaid() {
    if (unpaying) return;
    setUnpaying(true);
    setUnpaidError(null);
    try {
      await store.undoPayment(invoice.id);
      setUnpaidOpen(false);
      // Undo records the payment again, even after leaving this screen.
      notify("Marked unpaid", () => attempt(() => store.recordPayment(invoice.id)));
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      setUnpaidError(message);
    } finally {
      setUnpaying(false);
    }
  }

  async function cancelInvoice() {
    setCancelling(true);
    try {
      await store.cancelInvoice(invoice.id);
      setConfirming(false);
      // This page now shows the cancelled invoice, kept as a record.
      notify("Invoice cancelled");
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      notifyError(message);
    } finally {
      setCancelling(false);
    }
  }

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadInvoicePdf(html, number);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Screen
      back
      wide
      title={number}
      aside={<StatusTag status={invoice.status} size="md" />}
      subtitle={subtitle}
      action={
        invoice.status === "sent" ? (
          <>
            <Button variant="ghost" className="h-11" onPress={() => setConfirming(true)}>
              Cancel invoice
            </Button>
            <PendingButton
              variant="primary"
              className="h-11 px-5"
              pending={recording}
              pendingLabel="Recording…"
              onPress={() => void recordPayment()}
            >
              Record payment
            </PendingButton>
          </>
        ) : invoice.status === "paid" ? (
          <Button
            variant="ghost"
            className="h-11"
            onPress={() => {
              setUnpaidError(null);
              setUnpaidOpen(true);
            }}
          >
            Mark as unpaid
          </Button>
        ) : null
      }
    >
      <div className="grid grid-cols-[2fr_3fr] items-start gap-8">
        <div className="flex flex-col items-start gap-4">
          <section aria-label="Total" className={`${card} w-full`}>
            <p className="text-[13px] text-muted">Total</p>
            <p className="text-[34px] leading-tight font-bold tracking-tight tabular-nums">
              {formatCad(totals.totalCents)}
            </p>
            {sentDay ? (
              <div className="flex gap-8 text-sm">
                <div className="flex flex-col">
                  <span className="text-[13px] text-muted">Sent</span>
                  <span className="tabular-nums">{formatDayMonth(sentDay, today)}</span>
                </div>
                {waitingDays !== null ? (
                  <div className="flex flex-col">
                    <span className="text-[13px] text-muted">Waiting</span>
                    <span className="tabular-nums">
                      {waitingDays === 1 ? "1 day" : `${waitingDays} days`}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
          <section aria-labelledby="bill-to-heading" className="flex w-full flex-col">
            <div className={card}>
              <h2 id="bill-to-heading" className="text-[15px] font-semibold">
                Bill to
              </h2>
              <div className="flex items-center justify-between gap-2">
                <FundingChip
                  variant={billTo.kind === "funding" ? "funding" : "selfPay"}
                  label={billTo.kind === "funding" ? billTo.fundingName : "Self-pay"}
                />
                <StatusTag status={invoice.status} />
              </div>
              <p className="font-semibold [overflow-wrap:anywhere]">{billTo.name}</p>
              {billTo.kind === "funding" ? (
                <p className="text-sm text-muted [overflow-wrap:anywhere]">
                  {billToSummary(billTo, patientName)}
                </p>
              ) : null}
              <p className="flex items-start gap-2 text-sm text-muted">
                <Lock width={16} height={16} aria-hidden className="mt-px flex-none" />
                {billTo.kind === "funding"
                  ? "Locked once sent. Later changes to the funding don't alter this invoice."
                  : "Locked once sent."}
              </p>
            </div>
          </section>
          <dl className="flex w-full flex-col divide-y divide-separator rounded-2xl border border-border bg-surface">
            <div className="flex min-h-13 items-center justify-between gap-4 px-4 py-2">
              <dt>Visits</dt>
              <dd className="text-right tabular-nums">
                {invoiceVisitDates(visits, invoice, today)}
              </dd>
            </div>
            <div className="flex min-h-13 items-center justify-between gap-4 px-4 py-2">
              <dt>Tax</dt>
              <dd className="text-right tabular-nums">
                {invoiceTaxLabel(invoice, totals.taxCents)}
              </dd>
            </div>
          </dl>
        </div>

        <section aria-label="Invoice" className="flex flex-col items-start gap-3">
          <InvoiceFrame title={`Invoice ${number} as the patient sees it`} html={html} />
          <PendingButton
            variant="secondary"
            className="h-11"
            pending={downloading}
            pendingLabel="Preparing PDF…"
            onPress={() => void downloadPdf()}
          >
            Download PDF
          </PendingButton>
        </section>
      </div>

      <AlertDialog.Backdrop isOpen={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>Cancel {number}?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                Its visits go back to Ready to invoice. {number} stays in your records as cancelled
                and won't be used again.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button
                variant="secondary"
                className="h-11"
                autoFocus
                onPress={() => setConfirming(false)}
              >
                Keep invoice
              </Button>
              <PendingButton
                variant="danger"
                className="h-11"
                pending={cancelling}
                pendingLabel="Cancelling…"
                onPress={() => void cancelInvoice()}
              >
                Cancel invoice
              </PendingButton>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>

      <AlertDialog.Backdrop isOpen={unpaidOpen} onOpenChange={setUnpaidOpen}>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>Mark {number} as unpaid?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>It goes back to Waiting on payment.</p>
              {unpaidError ? (
                <p role="alert" className="mt-2 text-sm text-danger">
                  {unpaidError}
                </p>
              ) : null}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button
                variant="ghost"
                className="h-11"
                autoFocus
                onPress={() => setUnpaidOpen(false)}
              >
                Keep as paid
              </Button>
              <PendingButton
                variant="primary"
                className="h-11"
                pending={unpaying}
                pendingLabel="Saving…"
                onPress={() => void markUnpaid()}
              >
                Mark as unpaid
              </PendingButton>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </Screen>
  );
}
