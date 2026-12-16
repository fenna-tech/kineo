import { useClerk } from "@clerk/expo";
import { useSignInWithApple } from "@clerk/expo/apple";
import { fullNameFrom, ssoOutcome, type SsoOutcome, rememberSignUpName } from "@kineo/shared";

/**
 * "Continue with Apple" through Clerk's native flow: Apple's own sheet, no browser.
 * An existing account signs in; a new one is created, and if Clerk still needs the
 * Terms and Privacy agreement, the same `acceptTerms` as Google finishes it
 * (`useGoogleSignIn` works on whichever sign-up is waiting). A new account's name
 * from Apple goes into Your profile. Apple only shares the name the first time.
 */
export function useAppleSignIn(): { start: () => Promise<SsoOutcome> } {
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const clerk = useClerk();

  async function start(): Promise<SsoOutcome> {
    // Clerk's flow reports a closed Apple sheet the same way as a sign-up or sign-in
    // that's still waiting, so a cancel is told apart by Clerk having made no new
    // sign-up and no new sign-in. A new sign-in with no session (say, one waiting on a
    // second factor) is reported as incomplete, not cancelled.
    const signUpBefore = clerk.client?.signUp?.id ?? null;
    const signInBefore = clerk.client?.signIn?.id ?? null;
    const result = await startAppleAuthenticationFlow();
    const signUpId = result.signUp?.id ?? null;
    const signInId = result.signIn?.id ?? null;
    const created = signUpId !== null && signUpId !== signUpBefore ? result.signUp : undefined;
    const startedSignIn = signInId !== null && signInId !== signInBefore;
    if (result.createdSessionId && result.setActive) {
      await result.setActive({ session: result.createdSessionId });
    }
    const outcome = ssoOutcome({
      browserResult:
        result.createdSessionId === null && created === undefined && !startedSignIn
          ? "cancel"
          : null,
      createdSessionId: result.createdSessionId,
      usedExistingSession: false,
      signUpStatus: created?.status ?? null,
      signUpMissingFields: created?.missingFields ?? [],
    });
    if (outcome === "signed-in" && created?.createdSessionId) {
      rememberSignUpName(fullNameFrom(created.firstName, created.lastName));
    }
    return outcome;
  }

  return { start };
}
