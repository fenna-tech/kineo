/**
 * Deleting an account from inside the apps. The practitioner asks in Settings; the
 * server records the request and deletes the practice 90 days later
 * (supabase/migrations/…_account_deletion.sql, infra/account-deletion/delete-due.sh).
 * Until then, signing back in shows the date and offers to keep the account.
 *
 * The wording and the server calls are shared so the phone and the desktop app say
 * and do the same thing; each app only supplies how it reaches the server.
 */

import { formatDayMonthYear, localDateString } from "../dates/display";
import { FEEDBACK_EMAIL } from "../links";

/** Days between asking and the practice being deleted, as the privacy policy promises. */
export const ACCOUNT_DELETION_DAYS = 90;

/** The server's account deletion functions (PostgREST RPCs, all with no arguments). */
export type AccountDeletionRpc =
  "request_account_deletion" | "account_deletion_date" | "cancel_account_deletion";

/**
 * Calls one of the functions with the signed-in practitioner's session and returns
 * its parsed JSON result. Throws AccountDeletionError when it can't.
 */
export type CallAccountRpc = (name: AccountDeletionRpc) => Promise<unknown>;

/** Why a call failed, worded for the practitioner. */
export class AccountDeletionError extends Error {
  constructor(
    message: string,
    /** True when the server couldn't be reached at all (offline, say). */
    readonly offline = false,
  ) {
    super(message);
    this.name = "AccountDeletionError";
  }
}

export const ACCOUNT_DELETION_OFFLINE =
  "Couldn't reach the server. Check your internet connection and try again.";
export const ACCOUNT_DELETION_FAILED = `Something went wrong. Try again, or email ${FEEDBACK_EMAIL}.`;
export const ACCOUNT_DELETION_SIGNED_OUT =
  "Your session has expired. Sign in again, then try again.";

/** The practitioner-facing message for a failed HTTP status from the server. */
export function accountRpcStatusMessage(status: number): string {
  return status === 401 ? ACCOUNT_DELETION_SIGNED_OUT : ACCOUNT_DELETION_FAILED;
}

function asInstant(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  return value;
}

/** Asks for the account to be deleted. Returns when (an ISO instant). */
export async function requestAccountDeletion(call: CallAccountRpc): Promise<string> {
  const date = asInstant(await call("request_account_deletion"));
  if (!date) throw new AccountDeletionError(ACCOUNT_DELETION_FAILED);
  return date;
}

/** When the account will be deleted, or null when no deletion is waiting. */
export async function accountDeletionDate(call: CallAccountRpc): Promise<string | null> {
  return asInstant(await call("account_deletion_date"));
}

/** Keeps the account: the waiting deletion is called off. */
export async function cancelAccountDeletion(call: CallAccountRpc): Promise<void> {
  await call("cancel_account_deletion");
}

/**
 * The date a deletion asked for `now` would happen, for the confirmation before asking.
 * 90 days in UTC, as the server adds them (now() + interval '90 days' in a UTC session).
 */
export function expectedDeletionDate(now: Date): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() + ACCOUNT_DELETION_DAYS);
  return date.toISOString();
}

/** How long the apps wait for the deletion check before showing the practice anyway. */
export const DELETION_CHECK_WAIT_MS = 3000;

/** "16 Mar 2027": the deletion date (an ISO instant), in the device's own time zone. */
export function formatDeletionDate(instant: string): string {
  return formatDayMonthYear(localDateString(new Date(instant)));
}

/** The confirmation before asking. */
export function deleteAccountConfirmation(deleteOn: string): { title: string; body: string } {
  return {
    title: "Delete your account?",
    body:
      `Your practice, patients, notes and invoices will be deleted from our server on ${formatDeletionDate(deleteOn)}. ` +
      "Until then you can sign back in and keep your account.\n\n" +
      "Your College asks you to keep records. Before you go, save your invoices as PDFs " +
      `or email ${FEEDBACK_EMAIL} for a copy of your practice.`,
  };
}

/** The screen shown on signing in while a deletion is waiting. */
export function pendingDeletionMessage(
  deleteOn: string,
  device: "computer" | "phone",
): { title: string; body: string } {
  return {
    title: "Your account is set to be deleted",
    body:
      `Your practice will be deleted from our server on ${formatDeletionDate(deleteOn)}. ` +
      `Keep your account to carry on using Kineō on this ${device}.`,
  };
}

/** The part of fetch this needs (the shared package has no DOM types). */
export type AccountFetch = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const RPC_NAMES: readonly AccountDeletionRpc[] = [
  "request_account_deletion",
  "account_deletion_date",
  "cancel_account_deletion",
];

/**
 * A CallAccountRpc over fetch, for an app that can reach PostgREST directly (the
 * phone). `apiUrl` is PostgREST's base, e.g. https://kineo.fenna.tech/rest/v1, and
 * `token` gives the Clerk session token.
 */
export function fetchAccountRpc(
  fetchImpl: AccountFetch,
  apiUrl: string,
  token: () => Promise<string | null>,
): CallAccountRpc {
  return async (name) => {
    if (!RPC_NAMES.includes(name)) throw new AccountDeletionError(ACCOUNT_DELETION_FAILED);
    const jwt = await token();
    if (!jwt) throw new AccountDeletionError(ACCOUNT_DELETION_SIGNED_OUT);
    let response: Awaited<ReturnType<AccountFetch>>;
    try {
      response = await fetchImpl(`${apiUrl}/rpc/${name}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      throw new AccountDeletionError(ACCOUNT_DELETION_OFFLINE, true);
    }
    if (!response.ok) throw new AccountDeletionError(accountRpcStatusMessage(response.status));
    try {
      return await response.json();
    } catch {
      throw new AccountDeletionError(ACCOUNT_DELETION_FAILED);
    }
  };
}
