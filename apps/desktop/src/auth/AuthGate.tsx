import { useAuth, useClerk } from "@clerk/react";
import { CloudSlash } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { clerkErrorDetails, SIGN_IN_TEXT_AFTER_MS, signInError, signUpError } from "@kineo/shared";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { useEffect, useState, type ReactNode } from "react";
import { Splash } from "../components/Splash";
import { useElapsed } from "../components/useElapsed";
import { AuthCard } from "./AuthCard";
import { ContinueWithGoogle } from "./ContinueWithGoogle";
import { finishGoogleSignIn, nonceFromCallback } from "./googleSignIn";
import { GoogleTerms } from "./GoogleTerms";
import { SignIn } from "./SignIn";
import { SignUp } from "./SignUp";

/** Where "Continue with Google" is up to, for the line under its button. */
type GoogleState =
  | { kind: "idle" }
  | { kind: "waiting" }
  | { kind: "finishing" }
  | { kind: "error"; message: string };

const GOOGLE_NOTE: Record<"waiting" | "finishing", string> = {
  waiting: "Finish signing in with Google in your browser. Kineō opens again when you're done.",
  finishing: "Signing you in with Google…",
};
const GOOGLE_CALLBACK_HANDLED_KEY = "kineo.googleCallbackHandled";

/** Shows the app only once signed in; until then, sign-in (or creating an account). */
export function AuthGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const clerk = useClerk();
  // Signed out: sign in, create an account, or finish a new Google account.
  const [screen, setScreen] = useState<"sign-in" | "sign-up" | "google-terms">("sign-in");
  const [google, setGoogle] = useState<GoogleState>({ kind: "idle" });

  // Once signed in, start over at sign-in, so signing out never reopens an old step.
  useEffect(() => {
    if (!isSignedIn) return;
    setScreen("sign-in");
    setGoogle({ kind: "idle" });
  }, [isSignedIn]);

  // "Continue with Google" comes back through a kineo://sso-callback link: while the
  // app is open, or as the link that opened it.
  useEffect(() => {
    // Only in the app window, and only while signed out: nothing to undo otherwise.
    if (!isTauri() || isSignedIn !== false) return () => {};
    let ended = false;
    let stopListening: (() => void) | null = null;

    async function finish(nonce: string) {
      setGoogle({ kind: "finishing" });
      try {
        const outcome = await finishGoogleSignIn(clerk, nonce);
        if (outcome === "needs-terms") {
          setGoogle({ kind: "idle" });
          setScreen("google-terms");
        } else if (outcome === "incomplete") {
          setGoogle({
            kind: "error",
            message: signUpError({ code: "sign_up_incomplete" }).message,
          });
        } else {
          setGoogle({ kind: "idle" });
        }
      } catch (thrown) {
        setGoogle({ kind: "error", message: signInError(clerkErrorDetails(thrown)).message });
      }
    }
    function receive(links: string[] | null) {
      for (const link of links ?? []) {
        const nonce = nonceFromCallback(link);
        if (nonce === null || ended) continue;
        if (localStorage.getItem(GOOGLE_CALLBACK_HANDLED_KEY) === "true") continue;
        localStorage.setItem(GOOGLE_CALLBACK_HANDLED_KEY, "true");
        void finish(nonce);
      }
    }

    void onOpenUrl(receive).then((unlisten) => {
      if (ended) unlisten();
      else stopListening = unlisten;
    });
    void getCurrent().then(receive);
    return () => {
      ended = true;
      stopListening?.();
    };
  }, [clerk, isSignedIn]);

  if (clerk.status === "error") return <SignInUnavailable />;
  if (!isLoaded) return <CheckingSignIn />;
  if (!isSignedIn) {
    if (screen === "google-terms") return <GoogleTerms onBack={() => setScreen("sign-in")} />;
    const googleArea = (
      <div className="flex flex-col gap-2">
        <ContinueWithGoogle
          onStarted={() => {
            localStorage.removeItem(GOOGLE_CALLBACK_HANDLED_KEY);
            setGoogle({ kind: "waiting" });
          }}
          onError={(message) => setGoogle({ kind: "error", message })}
        />
        {google.kind === "error" ? (
          <p role="alert" className="text-sm text-danger">
            {google.message}
          </p>
        ) : google.kind === "idle" ? null : (
          <p role="status" className="text-sm text-muted">
            {GOOGLE_NOTE[google.kind]}
          </p>
        )}
      </div>
    );
    return screen === "sign-up" ? (
      <SignUp onSignIn={() => setScreen("sign-in")} google={googleArea} />
    ) : (
      <SignIn onCreateAccount={() => setScreen("sign-up")} google={googleArea} />
    );
  }
  return children;
}

/** The wordmark and a spinner; "Signing you in" only if the check takes over 2 seconds. */
function CheckingSignIn() {
  const slow = useElapsed(SIGN_IN_TEXT_AFTER_MS);
  return (
    <Splash label="Loading">
      {slow ? <p className="text-sm text-muted">Signing you in</p> : null}
    </Splash>
  );
}

function SignInUnavailable() {
  return (
    <AuthCard>
      <div className="flex flex-col items-center gap-3 text-center">
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-full bg-danger/10 text-danger"
        >
          <CloudSlash width={18} height={18} />
        </span>
        <h1 className="text-xl leading-7 font-semibold">Can't reach sign-in</h1>
        <p className="text-sm text-muted">
          Check your internet connection, then try again. Your notes and invoices on this computer
          are safe.
        </p>
        <Button variant="primary" className="h-9 px-4" onPress={() => window.location.reload()}>
          Try again
        </Button>
      </div>
    </AuthCard>
  );
}
