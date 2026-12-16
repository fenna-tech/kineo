import { clerkErrorDetails, signInError, signUpError } from "@kineo/shared";
import * as AppleAuthentication from "expo-apple-authentication";
import { useState } from "react";
import { Platform, View } from "react-native";
import { useUniwind } from "uniwind";
import { colorSchemeOf } from "@/theme/color-scheme";
import { useThemeColors } from "@/theme/theme-colors";
import { useAppleSignIn } from "./apple-sign-in";
import { useGoogleSignIn } from "./google-sign-in";

/** Matches the other buttons on the sign-in screens: 44 points tall, 6-point corners. */
const BUTTON_HEIGHT = 44;
const BUTTON_RADIUS = 6;

/**
 * "Continue with Apple", on the sign-in and Create an account screens, under Continue
 * with Google. Apple's own button, as its guidelines ask, in the outline style on a
 * light screen and white on a dark one. iPhone only. A new account that still needs
 * the Terms agreement goes to `onNeedsTerms`, unless `agreed`, as with Google.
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
  const { theme } = useUniwind();
  const colors = useThemeColors();
  const [busy, setBusy] = useState(false);

  async function continueWithApple() {
    if (busy) return;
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
      onError(signInError(clerkErrorDetails(thrown)).message);
    } finally {
      setBusy(false);
    }
  }

  const dark = colorSchemeOf(theme) === "dark";
  return (
    <View
      style={{ opacity: busy ? 0.6 : 1 }}
      accessibilityState={{ busy }}
      pointerEvents={busy ? "none" : "auto"}
    >
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          dark
            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE
        }
        cornerRadius={BUTTON_RADIUS}
        style={{ height: BUTTON_HEIGHT, width: "100%", backgroundColor: colors.pageBackground }}
        onPress={() => void continueWithApple()}
      />
    </View>
  );
}
