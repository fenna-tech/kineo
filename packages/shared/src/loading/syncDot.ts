import type { SyncStatusSummary } from "./firstSync";

declare function setInterval(handler: () => void, milliseconds: number): number;
declare function clearInterval(timer: number): void;

/** How often the apps check for local changes that haven't reached the server. */
export const PENDING_CHANGES_CHECK_MS = 2000;

/**
 * The quiet dot by the account area (desktop sidebar, phone Settings tab). It shows
 * only while something hasn't synced; when everything has, there is no dot.
 * - `pending`: local changes are waiting to reach the server (or the first sync runs).
 * - `offline`: the server can't be reached; changes stay on the device.
 * - `refused`: the server keeps refusing changes.
 */
export type SyncDot = "pending" | "offline" | "refused";

/** Which dot to show, or null for none. No status yet (offline demo, tests) shows none. */
export function syncDot(status: SyncStatusSummary | null, pendingChanges: boolean): SyncDot | null {
  if (status === null) return null;
  if (status.uploadRefused) return "refused";
  if (!status.connected) return "offline";
  if (pendingChanges || !status.hasSynced) return "pending";
  return null;
}

/** What the dot means, for its tooltip and screen readers. `device` is "phone" or "computer". */
export function syncDotLabel(dot: SyncDot, device: "phone" | "computer"): string {
  if (dot === "refused") return "Changes not saved. Kineō will keep trying.";
  if (dot === "offline") return `Offline. Changes are saved on this ${device}.`;
  return "Syncing changes";
}

/**
 * Checks now and every `intervalMs` whether local changes are waiting to upload, and
 * calls `onChange` with the answer whenever it changes (first answer included). A
 * failed check keeps the last answer. Returns a function that stops checking.
 */
export function watchPendingChanges(
  hasPendingChanges: () => Promise<boolean>,
  onChange: (pending: boolean) => void,
  intervalMs: number = PENDING_CHANGES_CHECK_MS,
): () => void {
  let stopped = false;
  let last: boolean | null = null;
  let running = false;
  async function check() {
    if (running) return;
    running = true;
    try {
      const pending = await hasPendingChanges();
      if (!stopped && pending !== last) {
        last = pending;
        onChange(pending);
      }
    } catch {
      // Keep the last answer; the next check tries again.
    } finally {
      running = false;
    }
  }
  void check();
  const timer = setInterval(() => void check(), intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
