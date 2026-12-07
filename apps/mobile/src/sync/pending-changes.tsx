import { watchPendingChanges } from "@kineo/shared";
import type { PowerSyncDatabase } from "@powersync/react-native";
import { createContext, useContext, useEffect, useState } from "react";

/** What this needs from the database: its upload queue. */
export type PendingChangesSource = Pick<PowerSyncDatabase, "getNextCrudTransaction">;

const PendingChangesContext = createContext(false);

export const PendingChangesProvider = PendingChangesContext.Provider;

/** Whether some local changes haven't reached the server yet (for the sync dot). */
export function usePendingChanges(): boolean {
  return useContext(PendingChangesContext);
}

/** Keeps checking the database's upload queue while mounted. */
export function usePendingChangesOf(db: PendingChangesSource): boolean {
  const [pending, setPending] = useState(false);
  useEffect(
    () => watchPendingChanges(async () => (await db.getNextCrudTransaction()) !== null, setPending),
    [db],
  );
  return pending;
}
