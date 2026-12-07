import { watchReachability } from "@kineo/shared";
import { useEffect, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { probeSyncServer } from "./probe";

/**
 * Whether the sync server answers, checked while `watching` and the app is in front.
 * True whenever it isn't being checked; each new check starts from true.
 */
export function useServerReachable(
  watching: boolean,
  probe: () => Promise<void> = probeSyncServer,
): boolean {
  const [inFront, setInFront] = useState(() => AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state: AppStateStatus) =>
      setInFront(state === "active"),
    );
    return () => subscription.remove();
  }, []);

  const active = watching && inFront;
  const [reachable, setReachable] = useState(true);
  useEffect(() => {
    setReachable(true);
    if (!active) return undefined;
    return watchReachability(probe, setReachable);
  }, [active, probe]);
  return reachable;
}
