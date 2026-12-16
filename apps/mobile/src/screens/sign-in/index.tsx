import { useClerk, useSignIn } from "@clerk/expo";
import {
  clerkErrorDetails,
  SIGN_IN_UNFINISHED,
  signInError,
  signInNextStep,
  type SignInError,
} from "@kineo/shared";
import { Button, FieldError, Input, type InputRef, Label, TextField } from "heroui-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { ContinueWithApple } from "@/auth/continue-with-apple";
import { ContinueWithGoogle } from "@/auth/continue-with-google";
import { PendingButton } from "@/components/pending-button";
import { ScreenLayout } from "@/components/screen";
import { Text } from "@/components/text";
import { Wordmark } from "@/components/wordmark";

type Step = "email" | "code" | "password";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Sign in with an emailed code (the default) or a password, as on desktop; or go to
 * Create an account.
 */
export function SignIn({
  onCreateAccount,
  onNeedsTerms,
}: {
  onCreateAccount: () => void;
  /** "Continue with Google" made a new account that still needs the Terms agreement. */
  onNeedsTerms: () => void;
}) {
  const { signIn } = useSignIn();
  const clerk = useClerk();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<SignInError | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordInput = useRef<InputRef>(null);
  /** The code step is Clerk asking for an email code after the password (a new device or a second factor). */
  const [secondFactor, setSecondFactor] = useState(false);

  const errorFor = (field: SignInError["field"]) => (error?.field === field ? error.message : null);

  function go(next: Step) {
    setError(null);
    if (next !== "code") setSecondFactor(false);
    setStep(next);
  }

  /** Makes the session the sign-in created (or one that already exists) active. */
  async function activate(): Promise<boolean> {
    const client = clerk.client;
    const sessionId = client?.signIn.createdSessionId ?? client?.sessions[0]?.id;
    if (!sessionId) return false;
    await clerk.setActive({ session: sessionId });
    return true;
  }

  async function run(action: () => Promise<{ error: unknown }>, onSuccess?: () => void) {
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await action();
      if (await activate()) return;
      if (failure) {
        setError(signInError(clerkErrorDetails(failure)));
        return;
      }
      const next = signInNextStep(clerk.client?.signIn);
      if (next.kind === "email_code" && !secondFactor) await startSecondFactor();
      else if (next.kind === "error") setError(next.error);
      else if (onSuccess) onSuccess();
      // Checking a password or code should have opened a session.
      else setError(SIGN_IN_UNFINISHED);
    } catch (thrown) {
      setError(signInError(clerkErrorDetails(thrown)));
    } finally {
      setBusy(false);
    }
  }

  /** Sends the email code Clerk asked for after the password, and shows the code step. */
  async function startSecondFactor() {
    const { error: failure } = await signIn.mfa.sendEmailCode();
    if (failure) {
      setError(signInError(clerkErrorDetails(failure)));
      return;
    }
    setCode("");
    setStep("code");
    setSecondFactor(true);
  }

  function checkEmail(): boolean {
    if (EMAIL_PATTERN.test(email.trim())) return true;
    setError(signInError({ code: "form_param_format_invalid__email_address" }));
    return false;
  }

  function sendCode() {
    if (!checkEmail()) return;
    void run(
      () => signIn.emailCode.sendCode({ emailAddress: email.trim() }),
      () => {
        setCode("");
        go("code");
      },
    );
  }

  function verifyCode() {
    if (code.trim() === "") {
      setError({ field: "code", message: "Enter the code from the email." });
      return;
    }
    void run(() =>
      secondFactor
        ? signIn.mfa.verifyEmailCode({ code: code.trim() })
        : signIn.emailCode.verifyCode({ code: code.trim() }),
    );
  }

  function sendNewCode() {
    if (secondFactor)
      void run(
        () => signIn.mfa.sendEmailCode(),
        () => setCode(""),
      );
    else sendCode();
  }

  function signInWithPassword() {
    if (!checkEmail()) return;
    if (password === "") {
      setError({ field: "password", message: "Enter your password." });
      return;
    }
    void run(() => signIn.password({ identifier: email.trim(), password }));
  }

  const emailField = (
    <TextField isRequired isInvalid={errorFor("email") !== null}>
      <Label>Email</Label>
      <Input
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (error?.field === "email") setError(null);
        }}
        autoFocus
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType={step === "email" ? "send" : "next"}
        // On the password step, Return moves on to the password field.
        submitBehavior={step === "email" ? "blurAndSubmit" : "submit"}
        onSubmitEditing={step === "email" ? sendCode : () => passwordInput.current?.focus()}
        accessibilityLabel="Email"
      />
      <FieldError>{errorFor("email")}</FieldError>
    </TextField>
  );

  const formError = errorFor("form");

  return (
    <ScreenLayout
      eyebrow={<Wordmark size={24} />}
      title={step === "code" ? "Check your email" : "Sign in"}
      large
      footer={
        step === "email" ? (
          <View className="flex-row flex-wrap items-center justify-center">
            <Text className="text-sm text-muted">New to Kineō?</Text>
            <Button variant="ghost" className="min-h-11 px-2" onPress={onCreateAccount}>
              Create an account
            </Button>
          </View>
        ) : undefined
      }
    >
      {step === "code" ? (
        <Text className="text-muted">We sent a code to {email.trim()}.</Text>
      ) : (
        <Text className="text-muted">
          Notes and invoices for your practice, on your phone and computer.
        </Text>
      )}

      {step === "email" ? (
        <View className="gap-5">
          {emailField}
          <Button className="min-h-11" isDisabled={busy} onPress={sendCode}>
            Email me a code
          </Button>
          <View className="flex-row items-center gap-3" accessibilityElementsHidden>
            <View className="h-px flex-1 bg-border" />
            <Text className="text-sm text-muted">or</Text>
            <View className="h-px flex-1 bg-border" />
          </View>
          <ContinueWithGoogle
            onNeedsTerms={onNeedsTerms}
            onError={(message) => setError(message === null ? null : { field: "form", message })}
          />
          <ContinueWithApple
            onNeedsTerms={onNeedsTerms}
            onError={(message) => setError(message === null ? null : { field: "form", message })}
          />
          <Button variant="ghost" className="min-h-11" onPress={() => go("password")}>
            Use a password instead
          </Button>
        </View>
      ) : null}

      {step === "code" ? (
        <View className="gap-5">
          <TextField isRequired isInvalid={errorFor("code") !== null}>
            <Label>Code</Label>
            <Input
              value={code}
              onChangeText={(value) => {
                setCode(value);
                if (error?.field === "code") setError(null);
              }}
              autoFocus
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="done"
              onSubmitEditing={verifyCode}
              accessibilityLabel="Code"
            />
            <FieldError>{errorFor("code")}</FieldError>
          </TextField>
          <PendingButton
            className="min-h-11"
            pending={busy}
            pendingLabel="Signing in…"
            label="Sign in"
            onPress={verifyCode}
          />
          <View className="flex-row flex-wrap justify-between gap-2">
            <Button variant="ghost" className="min-h-11" onPress={() => go("email")}>
              Use a different email
            </Button>
            <Button variant="ghost" className="min-h-11" isDisabled={busy} onPress={sendNewCode}>
              Send a new code
            </Button>
          </View>
        </View>
      ) : null}

      {step === "password" ? (
        <View className="gap-5">
          {emailField}
          <TextField isRequired isInvalid={errorFor("password") !== null}>
            <Label>Password</Label>
            <Input
              ref={passwordInput}
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (error?.field === "password") setError(null);
              }}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={signInWithPassword}
              accessibilityLabel="Password"
            />
            <FieldError>{errorFor("password")}</FieldError>
          </TextField>
          <PendingButton
            className="min-h-11"
            pending={busy}
            pendingLabel="Signing in…"
            label="Sign in"
            onPress={signInWithPassword}
          />
          <Button variant="ghost" className="min-h-11" onPress={() => go("email")}>
            Email me a code instead
          </Button>
        </View>
      ) : null}

      {formError ? (
        <Text accessibilityRole="alert" className="text-sm text-danger">
          {formError}
        </Text>
      ) : null}
    </ScreenLayout>
  );
}
