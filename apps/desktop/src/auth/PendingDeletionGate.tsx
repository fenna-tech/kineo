import { TrashBin } from "@gravity-ui/icons";
import {
  ACCOUNT_DELETION_FAILED,
  AccountDeletionError,
  accountDeletionDate,
  cancelAccountDeletion,
  DELETION_CHECK_WAIT_MS,
  pendingDeletionMessage,
} from "@kineo/shared";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PendingButton } from "../components/PendingButton";
import { clearToasts, notify, notifyError } from "../components/Toasts";
import { UnsyncedSignOutDialog } from "../components/UnsyncedSignOutDialog";
import { useAccount } from "./account";
import { AuthCard } from "./AuthCard";

const CHECKING = "checking";
const CLEAR = "clear";

/**
 * While the account is set to be deleted (asked for in Settings, on this computer or
 * another device), shows that instead of the app, with Keep my account and Sign out
 * (Figma "D / Account set to be deleted"). Checks on opening and each time
 * the window comes back into focus. Until the first answer it shows a blank page, for
 * at most a few seconds. When the server can't be reached it shows the app: the check
 * runs again next time, and the account isn't deleted for 90 days.
 */
export function PendingDeletionGate({ children }: { children: ReactNode }) {
  const account = useAccount();
  // "checking" until the first answer (or DELETION_CHECK_WAIT_MS), then "clear" or the date.
  const [state, setState] = useState<string>(CHECKING);
  // Answers to checks started before Keep my account are stale: only the latest counts.
  const latest = useRef(0);
  const call = account?.callAccountRpc;

  const check = useCallback(async () => {
    if (!call) return;
    const mine = ++latest.current;
    try {
      const date = await accountDeletionDate(call);
      if (mine === latest.current) setState(date ?? CLEAR);
    } catch {
      // Offline or signed out: show the practice, or keep showing what's shown now.
      if (mine === latest.current) setState((now) => (now === CHECKING ? CLEAR : now));
    }
  }, [call]);

  useEffect(() => {
    void check();
    // A slow connection shouldn't hold the practice back for long.
    const timer = setTimeout(
      () => setState((now) => (now === CHECKING ? CLEAR : now)),
      DELETION_CHECK_WAIT_MS,
    );
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [check]);

  if (!account || state === CLEAR) return children;
  if (state === CHECKING) {
    return (
      <main aria-busy="true" aria-label="Opening Kineō" className="min-h-screen bg-background" />
    );
  }
  return (
    <PendingDeletion
      deleteOn={state}
      onKept={() => {
        latest.current += 1;
        setState(CLEAR);
      }}
    />
  );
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
      // "Your account will be deleted on …" may still be showing from before sign-out.
      clearToasts();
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
