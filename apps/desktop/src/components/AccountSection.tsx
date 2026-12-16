import { TrashBin } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";
import {
  ACCOUNT_DELETION_FAILED,
  AccountDeletionError,
  deleteAccountConfirmation,
  expectedDeletionDate,
  formatDeletionDate,
  requestAccountDeletion,
} from "@kineo/shared";
import { useState } from "react";
import { useAccount } from "../auth/account";
import { PendingButton } from "./PendingButton";
import { SETTINGS_CARD } from "./SettingsScreen";
import { notify, notifyError } from "./Toasts";
import { UnsyncedSignOutDialog } from "./UnsyncedSignOutDialog";

/**
 * Settings › Appearance and account: who's signed in, and Sign out. Changes not yet on
 * the server are warned about first. Then Delete account (Figma "D / Settings · Delete
 * account"). Hidden outside a signed-in session.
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
    <>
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

        <UnsyncedSignOutDialog
          isOpen={confirming}
          busy={busy && confirming}
          onStay={() => setConfirming(false)}
          onSignOutAnyway={() => void run(true)}
        />
      </section>
      <DeleteAccountSection />
    </>
  );
}

/** Asks the server to delete the account in 90 days, then signs out and clears this computer. */
function DeleteAccountSection() {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // The date is worked out when the dialog opens, so it matches what the server records.
  const [deleteOn, setDeleteOn] = useState(() => expectedDeletionDate(new Date()));
  if (!account) return null;
  const { signOut, callAccountRpc } = account;
  const { title, body } = deleteAccountConfirmation(deleteOn);

  async function deleteAccount() {
    setDeleting(true);
    let date: string;
    try {
      date = await requestAccountDeletion(callAccountRpc);
    } catch (error) {
      setDeleting(false);
      notifyError(error instanceof AccountDeletionError ? error.message : ACCOUNT_DELETION_FAILED);
      return;
    }
    try {
      // Anything not yet uploaded belongs to a practice that's being deleted.
      await signOut({ discardUnsynced: true });
      notify(`Your account will be deleted on ${formatDeletionDate(date)}.`);
    } catch {
      setDeleting(false);
      setOpen(false);
      notifyError(
        `Your account will be deleted on ${formatDeletionDate(date)}, but Kineō couldn't sign you out. Quit Kineō, open it again and sign out.`,
      );
    }
  }

  return (
    <section
      aria-label="Delete account"
      className={`${SETTINGS_CARD} flex-row items-center justify-between gap-6`}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">Delete account</h2>
        <p className="text-sm text-muted">
          Your practice is deleted from our server 90 days after you ask. You can change your mind
          until then.
        </p>
      </div>
      <Button
        variant="secondary"
        className="h-11 shrink-0 px-4"
        onPress={() => {
          setDeleteOn(expectedDeletionDate(new Date()));
          setOpen(true);
        }}
      >
        Delete account
      </Button>

      <AlertDialog.Backdrop
        isOpen={open}
        onOpenChange={(next) => {
          if (!deleting) setOpen(next);
        }}
      >
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header className="flex flex-col items-start gap-3">
              <span
                aria-hidden
                className="flex size-9 items-center justify-center rounded-full bg-danger/10 text-danger"
              >
                <TrashBin width={18} height={18} />
              </span>
              <AlertDialog.Heading>{title}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              {body.split("\n\n").map((paragraph) => (
                <p key={paragraph} className="mb-3 last:mb-0">
                  {paragraph}
                </p>
              ))}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button
                variant="ghost"
                className="h-11"
                autoFocus
                isDisabled={deleting}
                onPress={() => setOpen(false)}
              >
                Keep account
              </Button>
              <PendingButton
                variant="danger"
                className="h-11"
                pending={deleting}
                pendingLabel="Deleting…"
                onPress={() => void deleteAccount()}
              >
                Delete account
              </PendingButton>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </section>
  );
}
