import { Pencil, TrashBin } from "@gravity-ui/icons";
import {
  Button,
  FieldError,
  Input,
  Label,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import {
  centsToInput,
  checkPriceItem,
  buildInvoiceNumber,
  formatCad,
  formatPercent,
  highestInvoiceNumber,
  INVOICE_DATE_FORMAT_LABELS,
  INVOICE_DATE_FORMATS,
  invoiceNumberStartProblem,
  localDateString,
  nextInvoiceNumber,
  parsePercent,
  type PriceItem,
  type PriceItemDraft,
  type PriceItemErrors,
} from "@kineo/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { InvoiceNumberFields } from "../components/InvoiceNumberFields";
import { PendingButton } from "../components/PendingButton";
import { PriceItemDialog } from "../components/PriceItemDialog";
import { SETTINGS_CARD, SettingsScreen } from "../components/SettingsScreen";
import { notify, notifyError } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import type { PracticeStore, SettingsInput } from "../data/practiceStore";

/** Runs a store change, turning a refused one into an error toast. Resolves to whether it worked. */
async function attempt(change: () => Promise<unknown>): Promise<boolean> {
  try {
    await change();
    return true;
  } catch (caught) {
    const message = userMessage(caught);
    if (message === null) throw caught;
    notifyError(message);
    return false;
  }
}

/**
 * Settings › Price list and tax: what you charge, your default tax rate and how invoice
 * numbers look. "Invoice numbers" in the settings nav opens the same page at that card.
 */
export function PriceList({ section = "price-list" }: { section?: "price-list" | "numbers" }) {
  const store = useStore();
  const { priceItems } = usePracticeData();
  const [adding, setAdding] = useState(false);

  return (
    <SettingsScreen
      title="Price list and tax"
      subtitle="Changing a price doesn't change invoices you've already made."
    >
      <section aria-labelledby="price-list-heading" className={SETTINGS_CARD}>
        <div className="flex items-center justify-between gap-4">
          <h2 id="price-list-heading" className="text-base font-semibold">
            Price list
          </h2>
          {priceItems.length > 0 ? (
            <Button variant="secondary" className="h-11 px-4" onPress={() => setAdding(true)}>
              Add item
            </Button>
          ) : null}
        </div>
        {priceItems.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-muted">
              No items yet. Add what you charge for so you can put it on invoices.
            </p>
            <Button variant="secondary" className="h-11" onPress={() => setAdding(true)}>
              Add your first item
            </Button>
          </div>
        ) : (
          <ul
            aria-label="Price list"
            className="flex flex-col divide-y divide-separator rounded-lg border border-border"
          >
            {priceItems.map((item) => (
              <PriceItemRow key={item.id} item={item} store={store} />
            ))}
          </ul>
        )}
      </section>

      <SettingsForm store={store} focusNumbers={section === "numbers"} />
      <PriceItemDialog isOpen={adding} onOpenChange={setAdding} />
    </SettingsScreen>
  );
}

function PriceItemRow({ item, store }: { item: PriceItem; store: PracticeStore }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PriceItemDraft>({ name: item.name, price: "" });
  const [errors, setErrors] = useState<PriceItemErrors>({});
  const [saving, setSaving] = useState(false);

  function startEditing() {
    setDraft({ name: item.name, price: centsToInput(item.unitPriceCents) });
    setErrors({});
    setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const result = checkPriceItem(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      if (
        await attempt(() =>
          store.updatePriceItem(item.id, { name: draft.name, unitPriceCents: result.cents }),
        )
      ) {
        setEditing(false);
        notify("Item updated");
      }
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <li aria-label={`Editing ${item.name}`} className="p-4">
        <form
          className="flex flex-wrap items-start gap-3"
          onSubmit={(event) => void save(event)}
          noValidate
        >
          <TextField
            className="min-w-48 flex-1"
            value={draft.name}
            onChange={(name) => setDraft((d) => ({ ...d, name }))}
            isInvalid={errors.name !== undefined}
          >
            <Label>Name</Label>
            <Input className="h-11" autoComplete="off" />
            <FieldError>{errors.name}</FieldError>
          </TextField>
          <TextField
            className="w-36"
            value={draft.price}
            onChange={(price) => setDraft((d) => ({ ...d, price }))}
            isInvalid={errors.price !== undefined}
          >
            <Label>Price ($)</Label>
            <Input className="h-11" inputMode="decimal" autoComplete="off" />
            <FieldError>{errors.price}</FieldError>
          </TextField>
          <div className="flex gap-2 pt-6">
            <PendingButton
              type="submit"
              variant="secondary"
              className="h-11"
              pending={saving}
              pendingLabel="Saving…"
            >
              Save item
            </PendingButton>
            <Button variant="ghost" className="h-11" onPress={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li aria-label={item.name} className="flex min-h-14 items-center gap-2 px-4 py-2">
      <span className="flex-1 font-medium">{item.name}</span>
      <span className="tabular-nums">{formatCad(item.unitPriceCents)}</span>
      <Button
        isIconOnly
        variant="ghost"
        aria-label={`Edit ${item.name}`}
        className="size-11 min-w-11"
        onPress={startEditing}
      >
        <Pencil width={18} height={18} aria-hidden />
      </Button>
      <Button
        isIconOnly
        variant="ghost"
        aria-label={`Remove ${item.name}`}
        className="size-11 min-w-11"
        onPress={() => {
          void attempt(() => store.removePriceItem(item.id)).then((removed) => {
            if (removed) {
              notify("Item removed", () => {
                void attempt(() => store.restorePriceItem(item));
              });
            }
          });
        }}
      >
        <TrashBin width={18} height={18} aria-hidden />
      </Button>
    </li>
  );
}

function SettingsForm({ store, focusNumbers }: { store: PracticeStore; focusNumbers: boolean }) {
  const numbersRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusNumbers) return;
    const heading = numbersRef.current;
    // jsdom has no scrollIntoView.
    heading?.scrollIntoView?.({ block: "start" });
    heading?.focus({ preventScroll: true });
  }, [focusNumbers]);
  const { settings, invoices } = usePracticeData();
  const [rate, setRate] = useState(() => formatPercent(settings.defaultTaxRateBasisPoints));
  const [rateError, setRateError] = useState<string | null>(null);
  const [format, setFormat] = useState(settings.invoiceNumberFormat);
  const [dateFormat, setDateFormat] = useState(settings.invoiceDateFormat);
  const savedNext = nextInvoiceNumber(invoices, settings.invoiceNumberStart);
  // Null until it's changed: until then the saved starting number stays as it is.
  const [next, setNext] = useState<string | null>(null);
  const [nextError, setNextError] = useState<string | null>(null);
  const lastSave = useRef<Promise<unknown>>(Promise.resolve());

  const today = localDateString(new Date());
  const nextValue = next ?? String(savedNext);
  const example = buildInvoiceNumber(
    format,
    /^\d+$/.test(nextValue) && Number(nextValue) >= 1 ? Number(nextValue) : savedNext,
    today,
  );

  /**
   * Saves the screen as it stands (with `changes` a choice just made), right away: a
   * typed field when it loses focus, a choice when it's made. A typed value that isn't
   * valid shows its error and keeps its saved value; the rest still saves.
   */
  async function persist(changes: Partial<SettingsInput> = {}) {
    const basisPoints = parsePercent(rate);
    const start = next === null ? settings.invoiceNumberStart : Number(next.trim());
    const startProblem =
      next === null
        ? null
        : /^\d+$/.test(next.trim())
          ? invoiceNumberStartProblem(start, highestInvoiceNumber(invoices) + 1)
          : "Enter a whole number of at least 1.";
    setRateError(basisPoints === null ? "Enter a tax rate from 0 to 100, like 5 or 12.5." : null);
    setNextError(startProblem);
    const input: SettingsInput = {
      defaultTaxRateBasisPoints: basisPoints ?? settings.defaultTaxRateBasisPoints,
      invoiceNumberFormat: { ...format, prefix: format.prefix.trim() },
      invoiceNumberStart: startProblem === null ? start : settings.invoiceNumberStart,
      invoiceDateFormat: dateFormat,
      ...changes,
    };
    if (basisPoints !== null) setRate(formatPercent(basisPoints));
    setFormat(input.invoiceNumberFormat);
    if (sameSettings(input, settings)) {
      if (startProblem === null) setNext(null);
      return;
    }
    // Saves run one after another, so a blur and a quick tap can't land out of order.
    const saving = lastSave.current.then(() => attempt(() => store.saveSettings(input)));
    lastSave.current = saving;
    if (await saving) {
      if (startProblem === null) setNext(null);
      notify("Settings saved");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="tax-heading" className={SETTINGS_CARD}>
        <h2 id="tax-heading" className="text-base font-semibold">
          Tax
        </h2>
        <TextField
          className="max-w-xs"
          value={rate}
          onChange={(value) => {
            setRate(value);
            setRateError(null);
          }}
          isInvalid={rateError !== null}
        >
          <Label>Default tax rate (%)</Label>
          <Input
            className="h-11"
            inputMode="decimal"
            autoComplete="off"
            onBlur={() => void persist()}
          />
          <FieldError>{rateError}</FieldError>
        </TextField>
        <p className="-mt-2 text-sm text-muted">
          Used when you turn tax on for an invoice. Tax is off by default.
        </p>
      </section>
      <section aria-labelledby="numbers-heading" className={SETTINGS_CARD}>
        <h2
          id="numbers-heading"
          ref={numbersRef}
          tabIndex={-1}
          className="text-base font-semibold focus:outline-none"
        >
          Invoice numbers
        </h2>
        <InvoiceNumberFields
          format={format}
          onFormatChange={(changed) => {
            setFormat(changed);
            // The prefix is typed, so it saves when it loses focus.
            if (changed.prefix === format.prefix) {
              void persist({ invoiceNumberFormat: { ...changed, prefix: changed.prefix.trim() } });
            }
          }}
          onTypedBlur={() => void persist()}
          next={nextValue}
          onNextChange={(value) => {
            setNext(value);
            setNextError(null);
          }}
          nextError={nextError}
          example={example}
          today={today}
        />
      </section>
      <section aria-labelledby="dates-heading" className={SETTINGS_CARD}>
        <h2 id="dates-heading" className="text-base font-semibold">
          Invoice dates
        </h2>
        <ToggleButtonGroup
          aria-labelledby="dates-heading"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={new Set([dateFormat])}
          onSelectionChange={(keys) => {
            const [key] = keys;
            const chosen = INVOICE_DATE_FORMATS.find((candidate) => candidate === key);
            if (chosen) {
              setDateFormat(chosen);
              void persist({ invoiceDateFormat: chosen });
            }
          }}
          className="flex-wrap self-start"
        >
          {INVOICE_DATE_FORMATS.map((key) => (
            <ToggleButton key={key} id={key} className="min-h-11 tabular-nums">
              {INVOICE_DATE_FORMAT_LABELS[key]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <p className="-mt-2 text-sm text-muted">
          How dates print on invoices. Sent invoices keep the format they were sent with.
        </p>
      </section>
    </div>
  );
}

/** Whether saving `input` would change nothing. */
function sameSettings(input: SettingsInput, saved: SettingsInput): boolean {
  return (
    input.defaultTaxRateBasisPoints === saved.defaultTaxRateBasisPoints &&
    input.invoiceNumberStart === saved.invoiceNumberStart &&
    input.invoiceDateFormat === saved.invoiceDateFormat &&
    JSON.stringify(input.invoiceNumberFormat) === JSON.stringify(saved.invoiceNumberFormat)
  );
}
