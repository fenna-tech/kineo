import { WriteError } from "@kineo/data";
import { FundingRuleError, InvoiceRuleError, NoteRuleError } from "@kineo/shared";
import { LogoError } from "../data/logos";
import { StoreError } from "../data/storeError";
import { notifyError } from "./Toasts";

/**
 * The message to show for an error a rule raised (a refused change), or null for
 * anything else, which callers should rethrow. Never includes patient details.
 */
export function userMessage(error: unknown): string | null {
  if (
    error instanceof WriteError ||
    error instanceof StoreError ||
    error instanceof FundingRuleError ||
    error instanceof NoteRuleError ||
    error instanceof InvoiceRuleError ||
    error instanceof LogoError
  ) {
    return error.message;
  }
  return null;
}

/** Runs a store change, showing a refused one as an error toast that says what to do. */
export function attempt(change: () => Promise<unknown>): void {
  change().catch((caught: unknown) => {
    const message = userMessage(caught);
    if (message === null) throw caught;
    notifyError(message);
  });
}
