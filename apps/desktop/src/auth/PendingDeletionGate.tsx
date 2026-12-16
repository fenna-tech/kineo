import { TrashBin } from "@gravity-ui/icons";
import {
  ACCOUNT_DELETION_FAILED,
  AccountDeletionError,
  accountDeletionDate,
  cancelAccountDeletion,
  pendingDeletionMessage,
} from "@kineo/shared";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PendingButton } from "../components/PendingButton";
import { notify, notifyError } from "../components/Toasts";
import { UnsyncedSignOutDialog } from "../components/UnsyncedSignOutDialog";
import { useAccount } from "./account";
import { AuthCard } from "./AuthCard";

/**
 * While the account is set to be deleted (asked for in Settings, on this computer or
 * another device), shows that instead of the app, with Keep my account and Sign out
 * (Figma "D / Account set to be deleted"). Checks on opening and each time the window
 * comes back into focus. When the server can't be reached it shows the app: the check
 * runs again next time, and the account isn't deleted for 90 days.
 */
export function PendingDeletionGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [deleteOn, setDeleteOn] = useState<string | null>(null);
  const call = account?.callAccountRpc;

  const check = useCallback(async () => {
    if (!call) return;
    try {
      setDeleteOn(await accountDeletionDate(call));
    } catch {
      // Offline or signed out: keep showing what's shown now.
    }
  }, [call]);

  useEffect(() => {
    void check();
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [check]);

  if (!account || deleteOn === null) return children;
  return <PendingDeletion deleteOn={deleteOn} onKept={() => setDeleteOn(null)} />;
}

function PendingDeletion({ deleteOn, onKept }: { deleteOn: string; onKept: () => void }) {
  const account = useAccount();
  const [keeping, setKeeping] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [confirming, setConfirming] = useState(false);
  if (!account) return null;
  const { signOut, callAccountRpc } = account;
  const { title, body } = pendingDeletionMessage(deleteOn, "computer");

  async function keep() {
    setKeeping(true);
    try {
      await cancelAccountDeletion(callAccountRpc);
      onKept();
      notify("Your account is kept.");
    } catch (error) {
      setKeeping(false);
      notifyError(error instanceof AccountDeletionError ? error.message : ACCOUNT_DELETION_FAILED);
    }
  }

  async function runSignOut(discardUnsynced: boolean) {
    setSigningOut(true);
    try {
      const result = await signOut({ discardUnsynced });
      if (result === "unsynced-changes") setConfirming(true);
    } catch {
      notifyError("Couldn't sign out. Quit Kineō, open it again and try again.");
    } finally {
      if (discardUnsynced) setConfirming(false);
      setSigningOut(false);
    }
  }

  return (
    <AuthCard>
      <div className="flex flex-col items-center gap-3 text-center">
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-full bg-danger/10 text-danger"
        >
          <TrashBin width={18} height={18} />
        </span>
        <h1 className="text-xl leading-7 font-semibold">{title}</h1>
        <p className="text-sm text-muted">{body}</p>
        <PendingButton
          variant="primary"
          className="h-9 px-4"
          pending={keeping}
          pendingLabel="Keeping your account…"
          isDisabled={signingOut}
          onPress={() => void keep()}
        >
          Keep my account
        </PendingButton>
        <PendingButton
          variant="ghost"
          className="h-9 px-4"
          pending={signingOut && !confirming}
          pendingLabel="Signing out…"
          isDisabled={keeping}
          onPress={() => void runSignOut(false)}
        >
          Sign out
        </PendingButton>
      </div>
      <UnsyncedSignOutDialog
        isOpen={confirming}
        busy={signingOut && confirming}
        onStay={() => setConfirming(false)}
        onSignOutAnyway={() => void runSignOut(true)}
      />
    </AuthCard>
  );
}
