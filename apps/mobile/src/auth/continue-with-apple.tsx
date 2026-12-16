import { clerkErrorDetails, signInError, signUpError } from "@kineo/shared";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Platform } from "react-native";
import { PendingButton } from "@/components/pending-button";
import { useThemeColors } from "@/theme/theme-colors";
import { useAppleSignIn } from "./apple-sign-in";
import { useGoogleSignIn } from "./google-sign-in";

/** What Apple's own sheet reports when it couldn't finish (no Apple Account, no network…). */
const APPLE_SHEET_FAILED =
  "Apple sign-in didn't finish. Check you're signed in to your Apple Account in Settings, then try again.";

/**
 * "Continue with Apple", on the sign-in and Create an account screens, under Continue
 * with Google and styled the same way, as Apple's guidelines allow for a custom
 * button: Apple's logo (the SF Symbol) and title in one colour. iPhone only. A new
 * account that still needs the Terms agreement goes to `onNeedsTerms`, unless
 * `agreed`, as with Google.
 */
export function ContinueWithApple({
  agreed = false,
  onNeedsTerms,
  onError,
}: {
  agreed?: boolean;
  onNeedsTerms: () => void;
  /** What went wrong, to show on the screen; null clears it. */
  onError: (message: string | null) => void;
}) {
  if (Platform.OS !== "ios") return null;
  return <AppleButton agreed={agreed} onNeedsTerms={onNeedsTerms} onError={onError} />;
}

function AppleButton({
  agreed,
  onNeedsTerms,
  onError,
}: {
  agreed: boolean;
  onNeedsTerms: () => void;
  onError: (message: string | null) => void;
}) {
  const { start } = useAppleSignIn();
  const { acceptTerms } = useGoogleSignIn();
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);

  async function continueWithApple() {
    setBusy(true);
    onError(null);
    try {
      const outcome = await start();
      if (outcome === "needs-terms") {
        if (!agreed) {
          onNeedsTerms();
          return;
        }
        const { error } = await acceptTerms();
        if (error) onError(signUpError(clerkErrorDetails(error)).message);
      } else if (outcome === "incomplete") {
        onError(signUpError({ code: "sign_up_incomplete" }).message);
      }
    } catch (thrown) {
      onError(
        isAppleSheetError(thrown)
          ? APPLE_SHEET_FAILED
          : signInError(clerkErrorDetails(thrown)).message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <PendingButton
      variant="outline"
      pending={busy}
      pendingLabel="Opening Apple…"
      label="Continue with Apple"
      icon={
        <SymbolView
          name="apple.logo"
          size={18}
          tintColor={colors.text}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      }
      className="min-h-11"
      onPress={() => void continueWithApple()}
    />
  );
}

/** Errors from Apple's sheet (expo-apple-authentication's ERR_REQUEST_… codes), not Clerk's. */
function isAppleSheetError(thrown: unknown): boolean {
  if (typeof thrown !== "object" || thrown === null || !("code" in thrown)) return false;
  return typeof thrown.code === "string" && thrown.code.startsWith("ERR_REQUEST");
}
