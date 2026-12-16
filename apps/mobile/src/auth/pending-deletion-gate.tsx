import {
  ACCOUNT_DELETION_FAILED,
  AccountDeletionError,
  accountDeletionDate,
  cancelAccountDeletion,
  DELETION_CHECK_WAIT_MS,
  pendingDeletionMessage,
} from "@kineo/shared";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, AppState, View } from "react-native";
import { PendingButton } from "@/components/pending-button";
import { Text } from "@/components/text";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icons";
import { Wordmark } from "@/components/wordmark";
import { useThemeColors } from "@/theme/theme-colors";
import { useAccount } from "./account";

const CHECKING = "checking";
const CLEAR = "clear";

/**
 * While the account is set to be deleted (asked for in Settings, on this phone or
 * another device), shows that instead of the app, with Keep my account and Sign out
 * (Figma "M / Account set to be deleted"). Checks on opening and each time
 * the app comes back to the front. Until the first answer it shows a blank page, for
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
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void check();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [check]);

  if (!account || state === CLEAR) return children;
  if (state === CHECKING) {
    return (
      <View
        accessibilityLabel="Opening Kineō"
        accessibilityState={{ busy: true }}
        className="flex-1 bg-background"
      />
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
  const { toast } = useToast();
  const colors = useThemeColors();
  const [keeping, setKeeping] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  if (!account) return null;
  const { signOut, callAccountRpc } = account;
  const { title, body } = pendingDeletionMessage(deleteOn, "phone");

  async function keep() {
    setKeeping(true);
    try {
      await cancelAccountDeletion(callAccountRpc);
      onKept();
      toast.show({ label: "Your account is kept." });
    } catch (error) {
      setKeeping(false);
      toast.show({
        variant: "danger",
        label: error instanceof AccountDeletionError ? error.message : ACCOUNT_DELETION_FAILED,
      });
    }
  }

  async function runSignOut(discardUnsynced: boolean) {
    setSigningOut(true);
    try {
      const result = await signOut({ discardUnsynced });
      if (result === "unsynced-changes") {
        // As in Settings: Stay signed in is the preferred choice.
        Alert.alert(
          "Some changes haven't been saved yet",
          "They're only on this phone and haven't reached the server. If you sign out now, they'll be lost. To keep them, stay signed in and connect to the internet until they've saved.",
          [
            { text: "Stay signed in", style: "cancel", isPreferred: true },
            { text: "Sign out anyway", style: "destructive", onPress: () => void runSignOut(true) },
          ],
        );
      }
    } catch {
      toast.show({
        variant: "danger",
        label: "Couldn't sign out. Check your internet connection and try again.",
      });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View className="flex-1 items-center justify-center gap-5 bg-background px-6">
      <View className="items-center gap-2">
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="size-11 items-center justify-center rounded-full bg-danger/10"
        >
          <Icon name="trash" size={22} color={colors.error} />
        </View>
        <Wordmark size={20} />
      </View>
      <View className="items-center gap-1.5">
        <Text
          accessibilityRole="header"
          className="text-center text-[20px] font-semibold text-foreground"
        >
          {title}
        </Text>
        <Text className="text-center text-[15px] text-muted">{body}</Text>
      </View>
      <View className="w-full gap-2">
        <PendingButton
          className="min-h-11 w-full"
          pending={keeping}
          pendingLabel="Keeping your account…"
          isDisabled={signingOut}
          label="Keep my account"
          onPress={() => void keep()}
        />
        <PendingButton
          variant="ghost"
          className="min-h-11 w-full"
          pending={signingOut}
          pendingLabel="Signing out…"
          isDisabled={keeping}
          label="Sign out"
          onPress={() => void runSignOut(false)}
        />
      </View>
    </View>
  );
}
