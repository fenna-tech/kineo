import type { SyncStatusSummary } from "./firstSync";

declare function setTimeout(handler: () => void, milliseconds: number): number;
declare function clearTimeout(timer: number): void;

// Sync's own `connected` stays true while its stream hangs (packets dropped: a dead
// Wi-Fi, a captive portal, a server outage), so the apps also ask the sync server
// now and then whether it answers (MAR-106).

/** How long after one check ends the next starts. */
export const REACHABILITY_CHECK_MS = 8000;
/** A check that hasn't been answered by then counts as a miss. */
export const REACHABILITY_TIMEOUT_MS = 5000;
/** Misses in a row before the server counts as unreachable, so one slow answer doesn't. */
export const REACHABILITY_MISSES = 2;

export interface ReachabilityOptions {
  intervalMs?: number;
  timeoutMs?: number;
  misses?: number;
}

/**
 * Asks `probe` now and every `intervalMs` whether the server answers: it resolves if
 * it did and rejects if not. The server starts out reachable; `onChange` is called
 * when it becomes unreachable (after `misses` failed or unanswered checks in a row)
 * and when it answers again. Returns a function that stops checking. Worst case, an
 * unreachable server is noticed after about misses × (intervalMs + timeoutMs).
 */
export function watchReachability(
  probe: () => Promise<void>,
  onChange: (reachable: boolean) => void,
  {
    intervalMs = REACHABILITY_CHECK_MS,
    timeoutMs = REACHABILITY_TIMEOUT_MS,
    misses = REACHABILITY_MISSES,
  }: ReachabilityOptions = {},
): () => void {
  let stopped = false;
  let reachable = true;
  let missed = 0;
  let timer: number | null = null;

  function answered(): Promise<boolean> {
    return new Promise((resolve) => {
      const giveUp = setTimeout(() => resolve(false), timeoutMs);
      probe().then(
        () => {
          clearTimeout(giveUp);
          resolve(true);
        },
        () => {
          clearTimeout(giveUp);
          resolve(false);
        },
      );
    });
  }

  async function check() {
    timer = null;
    const ok = await answered();
    if (stopped) return;
    missed = ok ? 0 : missed + 1;
    const now = ok || (reachable && missed < misses);
    if (now !== reachable) {
      reachable = now;
      onChange(now);
    }
    timer = setTimeout(() => void check(), intervalMs);
  }

  void check();
  return () => {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
  };
}

/** The status with `connected` false while the server doesn't answer. */
export function withReachability(
  status: SyncStatusSummary | null,
  reachable: boolean,
): SyncStatusSummary | null {
  if (status === null || reachable || !status.connected) return status;
  return { ...status, connected: false };
}
