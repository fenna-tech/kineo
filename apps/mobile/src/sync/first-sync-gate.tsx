import {
  FIRST_SYNC_OFFLINE_AFTER_MS,
  firstSyncCopy,
  firstSyncPhase,
  type SyncStatusSummary,
  withReachability,
} from "@kineo/shared";
import type { SyncStatus } from "@powersync/react-native";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Splash } from "@/components/splash";
import { Text } from "@/components/text";
import { useServerReachable } from "./reachability";

/** The part of PowerSync's status the apps use. */
type SyncState = Pick<SyncStatus, "hasSynced" | "connected">;

/** What the gate needs from the database: PowerSync's status and its changes. */
export interface SyncStatusSource {
  currentStatus: SyncState;
  registerListener(listener: { statusChanged?: (status: SyncState) => void }): () => void;
}

const SyncStatusContext = createContext<SyncStatusSummary | null>(null);

export const SyncStatusProvider = SyncStatusContext.Provider;

/** Null until PowerSync knows whether this phone has synced before. */
function summarise(source: SyncStatusSource): SyncStatusSummary | null {
  const { hasSynced, connected } = source.currentStatus;
  return hasSynced === undefined ? null : { hasSynced, connected };
}

/**
 * The sync status, kept up to date. With a source, it also checks while connected
 * that the sync server still answers: PowerSync's `connected` stays true while its
 * stream hangs on a dead connection, so without the check the phone wouldn't show
 * it's offline until the app restarts (MAR-106).
 */
export function useSyncStatus(
  source?: SyncStatusSource,
  probe?: () => Promise<void>,
): SyncStatusSummary | null {
  const fromContext = useContext(SyncStatusContext);
  const [status, setStatus] = useState(() => (source ? summarise(source) : null));
  useEffect(() => {
    if (!source) return undefined;
    setStatus(summarise(source));
    return source.registerListener({
      statusChanged: (changed) =>
        setStatus(
          changed.hasSynced === undefined
            ? null
            : { hasSynced: changed.hasSynced, connected: changed.connected },
        ),
    });
  }, [source]);
  const reachable = useServerReachable(Boolean(source && status?.connected), probe);
  const checked = useMemo(() => withReachability(status, reachable), [status, reachable]);
  return source ? checked : fromContext;
}

/** True once `ms` has passed while `active`. */
function useElapsed(ms: number, active: boolean): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    setElapsed(false);
    if (!active) return undefined;
    const timer = setTimeout(() => setElapsed(true), ms);
    return () => clearTimeout(timer);
  }, [ms, active]);
  return elapsed;
}

/**
 * Shows the app once this phone has finished its first sync. Before that (the first
 * sign-in on a phone) it says what's happening, once, and if there's no connection
 * for a few seconds, to connect to the internet. While the status isn't known yet it
 * shows a blank page, so a phone that has synced before never flashes it.
 */
export function FirstSyncGate({
  status,
  children,
}: {
  status: SyncStatusSummary | null;
  children: ReactNode;
}) {
  const waiting = status !== null && !status.hasSynced;
  const offlineWaitElapsed = useElapsed(FIRST_SYNC_OFFLINE_AFTER_MS, waiting);
  const phase = firstSyncPhase(status, offlineWaitElapsed);

  if (phase === "done") return <SyncStatusProvider value={status}>{children}</SyncStatusProvider>;
  if (phase === "checking") {
    return (
      <View
        accessibilityLabel="Opening Kineō"
        accessibilityState={{ busy: true }}
        className="flex-1 bg-background"
      />
    );
  }
  const copy = firstSyncCopy(phase, "phone");
  return (
    <Splash label="Opening your practice…">
      <Text
        accessibilityRole="header"
        className="text-center text-[20px] font-semibold text-foreground"
      >
        {copy.heading}
      </Text>
      <Text className="text-center text-[15px] text-muted">{copy.body}</Text>
    </Splash>
  );
}

/** The first-sync gate for a database. */
export function FirstSyncGateFor({ db, children }: { db: SyncStatusSource; children: ReactNode }) {
  return <FirstSyncGate status={useSyncStatus(db)}>{children}</FirstSyncGate>;
}
