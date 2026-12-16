import { toast } from "@heroui/react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { notifyError } from "./Toasts";

/** How often a running app looks for a new version, after the check at launch. */
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Automatic updates (Rust: src-tauri/src/updater.rs). At launch and every six hours,
 * the app downloads a newer version in the background if there is one, then shows a
 * toast that stays until it's used or closed: Restart to update. A closed toast comes
 * back at the next check, so an update isn't forgotten in an app left open. Nothing is shown when
 * there's no update or the check fails (offline, GitHub unreachable); it tries again
 * at the next check. Outside the Tauri window (a plain browser), it does nothing.
 */
export function UpdatePrompt() {
  useEffect(() => {
    if (!isTauri()) return undefined;
    let shown: string | null = null;
    let stopped = false;

    async function check() {
      let version: string | null;
      try {
        version = await invoke<string | null>("update_download");
      } catch {
        return;
      }
      if (stopped || !version || version === shown) return;
      shown = version;
      const id: string = toast(`Kineō ${version} is ready`, {
        description: "Restart to start using it. Save anything you're writing first.",
        timeout: 0,
        onClose: () => {
          shown = null;
        },
        actionProps: {
          children: "Restart to update",
          onPress: () => {
            toast.close(id);
            invoke("update_install").catch(() => {
              // The download is dropped on failure, so the next check fetches it again.
              shown = null;
              notifyError("Couldn't install the update. Kineō will try again later.");
            });
          },
        },
      });
    }

    void check();
    const timer = window.setInterval(() => void check(), UPDATE_CHECK_INTERVAL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);

  return null;
}
