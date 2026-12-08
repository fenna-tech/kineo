import { ChevronRight, CircleInfo, Plus } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import {
  FUNDING_PRESETS,
  fundingNotice,
  fundingTypeUsage,
  localDateString,
  personWords,
  resolvedPersonTerm,
  type FundingType,
} from "@kineo/shared";
import { useMemo } from "react";
import { useNavigate } from "react-router";
import { FundingChip } from "../components/FundingChip";
import { SettingsScreen } from "../components/SettingsScreen";
import { usePracticeData } from "../data/PracticeStoreProvider";

/** "Recipient name · first lines of the address", or "Recipient not set". */
function recipientLine(type: FundingType): string {
  const name = type.recipientName.trim();
  if (name === "") return "Recipient not set";
  const address = type.recipientAddress
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(", ");
  return address === "" ? name : `${name} · ${address}`;
}

/** "Claim number (on invoice) · Adjuster (not on invoice)". */
function detailsLine(type: FundingType): string {
  if (type.details.length === 0) return "No details";
  return type.details
    .map((detail) => `${detail.label.trim()} (${detail.showOnInvoice ? "on" : "not on"} invoice)`)
    .join(" · ");
}

const cydbPath = "/settings/funding-types/new?preset=cydb";

/**
 * Funding types, from Settings: who you bill besides the patient. Each type sets the
 * recipient and the details that print on the invoice. Starting points for common funders
 * open the editor filled in; nothing is saved until you save there.
 */
export function FundingTypes() {
  const navigate = useNavigate();
  const { fundingTypes, patientFundings, settings } = usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const today = localDateString(new Date());
  const sorted = useMemo(
    () => fundingTypes.toSorted((a, b) => a.name.localeCompare(b.name)),
    [fundingTypes],
  );
  const notice = fundingNotice(fundingTypes, today);

  /** A link that moves within the app, without the window trying to load a page. */
  const go = (path: string) => (event: { preventDefault: () => void }) => {
    event.preventDefault();
    void navigate(path);
  };

  return (
    <SettingsScreen
      wide
      title="Funding types"
      subtitle={`Who pays for some of your ${words.plural}. Each type sets the recipient and the details invoices need.`}
      action={
        <Button
          variant="primary"
          className="h-9"
          onPress={() => void navigate("/settings/funding-types/new")}
        >
          New funding type
        </Button>
      }
    >
      {notice === null ? null : (
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-border bg-accent-soft px-4 py-3 text-sm text-accent-soft-foreground"
        >
          <CircleInfo width={18} height={18} aria-hidden className="mt-px flex-none" />
          <p className="min-w-0 flex-1">{notice}</p>
          <a
            href={cydbPath}
            onClick={go(cydbPath)}
            className="inline-flex h-8 flex-none items-center rounded-lg border border-border bg-surface px-3 text-sm font-medium text-foreground hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:outline-focus"
          >
            Add CYDB
          </a>
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <p className="text-[15px] text-muted">
            No funding types yet. Add one, or start from a common type below.
          </p>
        </div>
      ) : (
        <ul
          aria-label="Funding types"
          className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface"
        >
          {sorted.map((type) => {
            const count = fundingTypeUsage(type.id, patientFundings, today);
            const path = `/settings/funding-types/${type.id}`;
            return (
              <li key={type.id}>
                <a
                  href={path}
                  onClick={go(path)}
                  className="flex items-center gap-4 px-4 py-3 hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <FundingChip variant="funding" label={type.name} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm text-foreground">{recipientLine(type)}</span>
                    <span className="text-[13px] text-muted">{detailsLine(type)}</span>
                  </span>
                  <span className="flex-none text-sm text-muted">
                    {`${count} ${count === 1 ? words.singular : words.plural}`}
                  </span>
                  <ChevronRight width={16} height={16} aria-hidden className="text-muted" />
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <section aria-labelledby="presets-heading" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="presets-heading" className="mr-1 text-sm text-muted">
            Start from:
          </h2>
          {FUNDING_PRESETS.map((preset) => {
            const path = `/settings/funding-types/new?preset=${preset.key}`;
            return (
              <a
                key={preset.key}
                href={path}
                onClick={go(path)}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-sm font-medium hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:outline-focus"
              >
                <Plus width={14} height={14} aria-hidden />
                {preset.chipLabel}
              </a>
            );
          })}
        </div>
        <p className="text-[13px] text-muted">
          Starting points only. Check each funder's current requirements before you bill. You can
          change everything.
        </p>
      </section>
    </SettingsScreen>
  );
}
