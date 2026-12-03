import { useClerk, useSignIn } from "@clerk/react";
import {
  clerkErrorDetails as details,
  SIGN_IN_UNFINISHED,
  signInError,
  signInNextStep,
  type SignInError,
} from "@kineo/shared";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { PendingButton } from "../components/PendingButton";
import { AuthBack, AuthCard, AuthHeading, OrDivider } from "./AuthCard";

type Step = "email" | "code" | "password";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sign in with an emailed code (the default) or a password; or go to Create an account. */
export function SignIn({
  onCreateAccount,
  google,
}: {
  onCreateAccount: () => void;
  /** "Continue with Google" and its status line, under Email me a code. */
  google: ReactNode;
}) {
  const { signIn } = useSignIn();
  const clerk = useClerk();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<SignInError | null>(null);
  const [busy, setBusy] = useState(false);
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
        setError(signInError(details(failure)));
        return;
      }
      const next = signInNextStep(clerk.client?.signIn);
      if (next.kind === "email_code" && !secondFactor) await startSecondFactor();
      else if (next.kind === "error") setError(next.error);
      else if (onSuccess) onSuccess();
      // Checking a password or code should have opened a session.
      else setError(SIGN_IN_UNFINISHED);
    } catch (thrown) {
      setError(signInError(details(thrown)));
    } finally {
      setBusy(false);
    }
  }

  /** Sends the email code Clerk asked for after the password, and shows the code step. */
  async function startSecondFactor() {
    const { error: failure } = await signIn.mfa.sendEmailCode();
    if (failure) {
      setError(signInError(details(failure)));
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

  function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (!checkEmail()) return;
    void run(
      () => signIn.emailCode.sendCode({ emailAddress: email.trim() }),
      () => {
        setCode("");
        go("code");
      },
    );
  }

  function verifyCode(event: FormEvent) {
    event.preventDefault();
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

  function signInWithPassword(event: FormEvent) {
    event.preventDefault();
    if (!checkEmail()) return;
    if (password === "") {
      setError({ field: "password", message: "Enter your password." });
      return;
    }
    void run(() => signIn.password({ identifier: email.trim(), password }));
  }

  const emailField = (
    <TextField
      isRequired
      type="email"
      isInvalid={errorFor("email") !== null}
      value={email}
      onChange={(value) => {
        setEmail(value);
        if (error?.field === "email") setError(null);
      }}
      autoFocus
    >
      <Label>Email</Label>
      <Input className="h-9" autoComplete="email" />
      <FieldError>{errorFor("email")}</FieldError>
    </TextField>
  );

  const formError = errorFor("form");

  const newHere = (
    <p className="flex items-center justify-center gap-1 text-sm text-muted">
      New to Kineō?
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-1 font-medium text-accent"
        onPress={onCreateAccount}
      >
        Create an account
      </Button>
    </p>
  );

  return (
    <AuthCard below={step === "email" ? newHere : undefined} legal={step === "email"}>
      {step === "code" ? <AuthBack onPress={() => go("email")} /> : null}
      <AuthHeading title={step === "code" ? "Check your email" : "Sign in"}>
        {step === "code"
          ? `We sent a code to ${email.trim()}.`
          : "Notes and invoices for your practice, on this computer and your phone."}
      </AuthHeading>

      {step === "email" ? (
        <form className="flex flex-col gap-4" onSubmit={sendCode} noValidate>
          {emailField}
          <Button type="submit" variant="primary" className="h-9 w-full" isPending={busy}>
            Email me a code
          </Button>
          <OrDivider />
          {google}
          <Button variant="ghost" className="h-9 w-full" onPress={() => go("password")}>
            Use a password instead
          </Button>
        </form>
      ) : null}

      {step === "code" ? (
        <form className="flex flex-col gap-4" onSubmit={verifyCode} noValidate>
          <TextField
            isRequired
            isInvalid={errorFor("code") !== null}
            value={code}
            onChange={(value) => {
              setCode(value);
              if (error?.field === "code") setError(null);
            }}
            autoFocus
          >
            <Label>Code</Label>
            <Input
              className="h-9 text-center text-base font-semibold tracking-[0.4em] tabular-nums"
              inputMode="numeric"
              autoComplete="one-time-code"
            />
            <FieldError>{errorFor("code")}</FieldError>
          </TextField>
          <PendingButton
            type="submit"
            variant="primary"
            className="h-9 w-full"
            pending={busy}
            pendingLabel="Signing in…"
          >
            Sign in
          </PendingButton>
          <Button variant="ghost" className="h-9 w-full" isDisabled={busy} onPress={sendNewCode}>
            Send a new code
          </Button>
        </form>
      ) : null}

      {step === "password" ? (
        <form className="flex flex-col gap-4" onSubmit={signInWithPassword} noValidate>
          {emailField}
          <TextField
            isRequired
            type="password"
            isInvalid={errorFor("password") !== null}
            value={password}
            onChange={(value) => {
              setPassword(value);
              if (error?.field === "password") setError(null);
            }}
          >
            <Label>Password</Label>
            <Input className="h-9" autoComplete="current-password" />
            <FieldError>{errorFor("password")}</FieldError>
          </TextField>
          <PendingButton
            type="submit"
            variant="primary"
            className="h-9 w-full"
            pending={busy}
            pendingLabel="Signing in…"
          >
            Sign in
          </PendingButton>
          <Button variant="ghost" className="h-9 w-full" onPress={() => go("email")}>
            Email me a code instead
          </Button>
        </form>
      ) : null}

      {formError ? (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      ) : null}
    </AuthCard>
  );
}
