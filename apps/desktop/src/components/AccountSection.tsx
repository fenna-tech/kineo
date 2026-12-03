import { CloudSlash } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";
import { useState } from "react";
import { useAccount } from "../auth/account";
import { PendingButton } from "./PendingButton";
import { SETTINGS_CARD } from "./SettingsScreen";
import { notifyError } from "./Toasts";

/**
 * Settings › Appearance and account: who's signed in, and Sign out. Changes not yet on
 * the server are warned about first. Hidden outside a signed-in session.
 */
export function AccountSection() {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (!account) return null;
  const { email, signOut } = account;

  async function run(discardUnsynced: boolean) {
    setBusy(true);
    try {
      const result = await signOut({ discardUnsynced });
      if (result === "unsynced-changes") setConfirming(true);
    } catch {
      notifyError("Couldn't sign out. Quit Kineō, open it again and try again.");
    } finally {
      if (discardUnsynced) setConfirming(false);
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Account"
      className={`${SETTINGS_CARD} flex-row items-center justify-between`}
    >
      <p className="text-sm">{email ? `Signed in as ${email}` : "Signed in"}</p>
      <PendingButton
        variant="secondary"
        className="h-11 px-4"
        pending={busy && !confirming}
        pendingLabel="Signing out…"
        onPress={() => void run(false)}
      >
        Sign out
      </PendingButton>

      <AlertDialog.Backdrop
        isOpen={confirming}
        onOpenChange={(open) => {
          if (!busy) setConfirming(open);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header className="flex flex-col items-start gap-3">
              <span
                aria-hidden
                className="flex size-9 items-center justify-center rounded-full bg-(--tag-sent-bg) text-(--tag-sent-fg)"
              >
                <CloudSlash width={18} height={18} />
              </span>
              <AlertDialog.Heading>Some changes haven&apos;t been saved yet</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                They&apos;re only on this computer and haven&apos;t reached the server. If you sign
                out now, they&apos;ll be lost. To keep them, stay signed in and connect to the
                internet until they&apos;ve saved.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <PendingButton
                variant="ghost"
                className="h-11"
                pending={busy && confirming}
                pendingLabel="Signing out…"
                onPress={() => void run(true)}
              >
                Sign out anyway
              </PendingButton>
              <Button
                variant="primary"
                className="h-11"
                autoFocus
                isDisabled={busy}
                onPress={() => setConfirming(false)}
              >
                Stay signed in
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </section>
  );
}
