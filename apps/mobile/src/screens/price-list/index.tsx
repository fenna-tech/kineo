import type { PracticeWriter } from "@kineo/data";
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
import { Button, FieldError, Input, Label, TextField } from "heroui-native";
import { useToast } from "@/components/toast";
import { useRef, useState } from "react";
import { View } from "react-native";
import { InvoiceNumberFields } from "@/components/invoice-number-fields";
import { ChoiceRow, ListCard, rowBorder } from "@/components/list-card";
import { PendingButton } from "@/components/pending-button";
import { PriceItemSheet } from "@/components/price-item-sheet";
import { Screen } from "@/components/screen";
import { Text } from "@/components/text";
import { FormSkeleton } from "@/components/skeletons";
import { PracticeGate, usePracticeData, usePracticeWriter } from "@/data/practice-data";
import { userMessage } from "@/utils/user-message";

/**
 * Runs a change and resolves to whether it worked; a refused one becomes a toast
 * that says what to do.
 */
function useAttempt(): (change: () => Promise<unknown>, done: string) => Promise<boolean> {
  const { toast } = useToast();
  return async (change, done) => {
    try {
      await change();
      toast.show(done);
      return true;
    } catch (caught) {
      // A rule's own message is safe to show; anything else may hold details.
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "That change couldn't be saved. Try again.",
      });
      return false;
    }
  };
}

/** Price list and tax: what you charge, your default tax rate and invoice numbers. */
function PriceListScreen() {
  const writer = usePracticeWriter();
  const { priceItems } = usePracticeData();
  const [adding, setAdding] = useState(false);

  return (
    <Screen
      backText="Settings"
      title="Price list and tax"
      subtitle="What you charge, your tax rate and how invoice numbers look."
    >
      <View className="gap-3">
        <View className="min-h-11 flex-row items-center justify-between gap-3">
          <Text accessibilityRole="header" className="font-semibold text-base text-foreground">
            Price list
          </Text>
          <Button variant="ghost" className="min-h-11" onPress={() => setAdding(true)}>
            <Button.Label className="text-link">Add item</Button.Label>
          </Button>
        </View>
        {priceItems.length === 0 ? (
          <Text className="text-sm text-muted">
            No items yet. Add what you charge for so you can put it on invoices.
          </Text>
        ) : (
          <ListCard label="Price list">
            {priceItems.map((item, index) => (
              <View key={item.id} className={`px-4 ${rowBorder(index === 0)}`}>
                <PriceItemRow item={item} writer={writer} />
              </View>
            ))}
          </ListCard>
        )}
        <Text className="text-sm text-muted">
          Changing a price doesn't change invoices you've already made.
        </Text>
      </View>

      <SettingsForm writer={writer} />
      <PriceItemSheet isOpen={adding} onOpenChange={setAdding} />
    </Screen>
  );
}

/** The two fields of an item, with their errors underneath. */
function ItemFields({
  draft,
  errors,
  nameLabel,
  namePlaceholder,
  onChange,
}: {
  draft: PriceItemDraft;
  errors: PriceItemErrors;
  nameLabel: string;
  namePlaceholder?: string;
  onChange: (change: Partial<PriceItemDraft>) => void;
}) {
  return (
    <>
      <TextField isInvalid={errors.name !== undefined}>
        <Label>{nameLabel}</Label>
        <Input
          value={draft.name}
          onChangeText={(name) => onChange({ name })}
          placeholder={namePlaceholder}
          autoCapitalize="sentences"
          autoComplete="off"
          accessibilityLabel={nameLabel}
        />
        <FieldError>{errors.name}</FieldError>
      </TextField>
      <TextField isInvalid={errors.price !== undefined}>
        <Label>Price ($)</Label>
        <Input
          value={draft.price}
          onChangeText={(price) => onChange({ price })}
          placeholder="0.00"
          keyboardType="decimal-pad"
          autoComplete="off"
          accessibilityLabel={`${nameLabel}: price in dollars`}
        />
        <FieldError>{errors.price}</FieldError>
      </TextField>
    </>
  );
}

function PriceItemRow({ item, writer }: { item: PriceItem; writer: PracticeWriter }) {
  const attempt = useAttempt();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<PriceItemDraft>({ name: item.name, price: "" });
  const [errors, setErrors] = useState<PriceItemErrors>({});
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  function startEditing() {
    setDraft({ name: item.name, price: centsToInput(item.unitPriceCents) });
    setErrors({});
    setEditing(true);
  }

  async function save() {
    const result = checkPriceItem(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    const saved = await attempt(
      () => writer.updatePriceItem(item.id, { name: draft.name, unitPriceCents: result.cents }),
      "Item updated",
    );
    setSaving(false);
    if (saved) setEditing(false);
  }

  async function remove() {
    try {
      await writer.removePriceItem(item.id);
      // Stays until used or swiped away: it's the only way back (design brief).
      toast.show({
        label: "Item removed",
        duration: "persistent",
        actionLabel: "Undo",
        onActionPress: ({ hide }) => {
          hide();
          writer.restorePriceItem(item).catch((caught: unknown) => {
            toast.show({
              variant: "danger",
              label: userMessage(caught) ?? "The item couldn't be put back. Try again.",
            });
          });
        },
      });
    } catch (caught) {
      toast.show({
        variant: "danger",
        label: userMessage(caught) ?? "The item couldn't be removed. Try again.",
      });
    }
  }

  if (editing) {
    return (
      <View accessibilityLabel={`Editing ${item.name}`} className="gap-3 py-3">
        <ItemFields
          draft={draft}
          errors={errors}
          nameLabel="Name"
          onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
        />
        <View className="flex-row gap-2">
          <PendingButton
            variant="secondary"
            label="Save item"
            pendingLabel="Saving…"
            pending={saving}
            onPress={() => void save()}
          />
          <Button variant="ghost" className="min-h-11" onPress={() => setEditing(false)}>
            Cancel
          </Button>
        </View>
      </View>
    );
  }

  return (
    <View accessibilityLabel={item.name} className="py-2">
      <View className="min-h-11 flex-row items-center justify-between gap-3">
        <Text className="shrink font-medium text-foreground">{item.name}</Text>
        <Text className="text-foreground tabular-nums">{formatCad(item.unitPriceCents)}</Text>
      </View>
      <View className="-ml-3 flex-row gap-2">
        <Button
          variant="ghost"
          className="min-h-11"
          accessibilityLabel={`Edit ${item.name}`}
          onPress={startEditing}
        >
          Edit
        </Button>
        <Button
          variant="ghost"
          className="min-h-11"
          accessibilityLabel={`Remove ${item.name}`}
          onPress={() => void remove()}
        >
          Remove
        </Button>
      </View>
    </View>
  );
}

type SettingsInput = Parameters<PracticeWriter["saveSettings"]>[0];

/** Whether saving `input` would change nothing. */
function sameSettings(input: SettingsInput, saved: SettingsInput): boolean {
  return (
    input.defaultTaxRateBasisPoints === saved.defaultTaxRateBasisPoints &&
    input.invoiceNumberStart === saved.invoiceNumberStart &&
    input.invoiceDateFormat === saved.invoiceDateFormat &&
    JSON.stringify(input.invoiceNumberFormat) === JSON.stringify(saved.invoiceNumberFormat)
  );
}

/**
 * The tax and invoice number settings. They save right away: a typed field when it
 * loses focus, a choice when it's made.
 */
function SettingsForm({ writer }: { writer: PracticeWriter }) {
  const attempt = useAttempt();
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
   * Saves the screen as it stands, with `changes` a choice just made. A typed value
   * that isn't valid shows its error and keeps its saved value; the rest still saves.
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
    const saving = lastSave.current.then(() =>
      attempt(() => writer.saveSettings(input), "Settings saved"),
    );
    lastSave.current = saving;
    if (await saving) {
      if (startProblem === null) setNext(null);
    }
  }

  return (
    <View className="gap-4 pt-4">
      <Text accessibilityRole="header" className="font-semibold text-base text-foreground">
        Tax and invoice numbers
      </Text>
      <View className="gap-1">
        <TextField isInvalid={rateError !== null}>
          <Label>Default tax rate (%)</Label>
          <Input
            value={rate}
            onChangeText={(value) => {
              setRate(value);
              setRateError(null);
            }}
            onBlur={() => void persist()}
            keyboardType="decimal-pad"
            autoComplete="off"
            accessibilityLabel="Default tax rate (%)"
          />
          <FieldError>{rateError}</FieldError>
        </TextField>
        <Text className="text-sm text-muted">
          Used when you turn tax on for an invoice. Tax is off by default.
        </Text>
      </View>
      <Text accessibilityRole="header" className="pt-2 font-semibold text-foreground">
        Invoice numbers
      </Text>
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
      <Text accessibilityRole="header" className="pt-2 font-semibold text-foreground">
        Invoice dates
      </Text>
      <View className="gap-1">
        <ListCard label="Invoice dates" role="radiogroup">
          {INVOICE_DATE_FORMATS.map((key, index) => (
            <ChoiceRow
              key={key}
              first={index === 0}
              label={INVOICE_DATE_FORMAT_LABELS[key]}
              selected={key === dateFormat}
              onPress={() => {
                setDateFormat(key);
                void persist({ invoiceDateFormat: key });
              }}
            />
          ))}
        </ListCard>
        <Text className="text-sm text-muted">
          How dates print on invoices. Sent invoices keep the format they were sent with.
        </Text>
      </View>
    </View>
  );
}

/** PriceList, behind a skeleton in its shape until the practice has been read. */
export function PriceList() {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <FormSkeleton title="Price list and tax" backText="Settings" showBlocks={showBlocks} />
      )}
    >
      <PriceListScreen />
    </PracticeGate>
  );
}
