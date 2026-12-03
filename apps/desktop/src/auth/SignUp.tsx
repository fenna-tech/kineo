import { useSignUp } from "@clerk/react";
import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import {
  clerkErrorDetails as details,
  signUpError,
  signUpProblems,
  type SignUpError,
  type SignUpErrorField,
} from "@kineo/shared";
import { useState, type FormEvent, type ReactNode } from "react";
import { AuthBack, AuthCard, AuthHeading, OrDivider } from "./AuthCard";
import { rememberSignUpName } from "./signUpName";
import { TermsAgreement } from "./TermsAgreement";

type Step = "details" | "code";

/**
 * Create an account: full name, email and the Terms and Privacy agreement, then the
 * emailed code. The new account is signed in straight away, and the name becomes
 * Your profile's full name once the practice is open.
 */
export function SignUp({
  onSignIn,
  google,
}: {
  onSignIn: () => void;
  /** "Continue with Google" and its status line, under Email me a code. */
  google: ReactNode;
}) {
  const { signUp } = useSignUp();
  const [step, setStep] = useState<Step>("details");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<SignUpError[]>([]);
  const [busy, setBusy] = useState(false);

  const errorFor = (field: SignUpErrorField) =>
    errors.find((error) => error.field === field)?.message ?? null;
  const clear = (field: SignUpErrorField) =>
    setErrors((current) => current.filter((error) => error.field !== field));

  /** Runs Clerk steps in turn, stopping at the first one that reports an error. */
  async function run(steps: (() => Promise<{ error: unknown }>)[], onSuccess: () => void) {
    setBusy(true);
    setErrors([]);
    try {
      for (const next of steps) {
        const { error } = await next();
        if (error) {
          setErrors([signUpError(details(error))]);
          return;
        }
      }
      onSuccess();
    } catch (thrown) {
      setErrors([signUpError(details(thrown))]);
    } finally {
      setBusy(false);
    }
  }

  function sendCode(event: FormEvent) {
    event.preventDefault();
    const problems = signUpProblems({ fullName, email, agreed });
    if (problems.length > 0) {
      setErrors(problems);
      return;
    }
    void run(
      [
        () => signUp.create({ emailAddress: email.trim(), legalAccepted: true }),
        () => signUp.verifications.sendEmailCode(),
      ],
      () => {
        setCode("");
        setStep("code");
      },
    );
  }

  function sendNewCode() {
    void run([() => signUp.verifications.sendEmailCode()], () => setCode(""));
  }

  function createAccount(event: FormEvent) {
    event.preventDefault();
    if (code.trim() === "") {
      setErrors([{ field: "code", message: "Enter the code from the email." }]);
      return;
    }
    void run(
      [
        () => signUp.verifications.verifyEmailCode({ code: code.trim() }),
        async () => {
          if (signUp.status !== "complete") {
            // Clerk asks for more than Kineō's sign-up collects (its settings need fixing).
            return { error: { code: "sign_up_incomplete" } };
          }
          // Held until the practice is open; finishing signs in and leaves this screen.
          rememberSignUpName(fullName);
          return signUp.finalize();
        },
      ],
      () => {},
    );
  }

  const formError = errorFor("form");

  return (
    <AuthCard legal={step === "details"}>
      {step === "code" ? (
        <AuthBack
          onPress={() => {
            setErrors([]);
            setStep("details");
          }}
        />
      ) : null}
      <AuthHeading title={step === "code" ? "Check your email" : "Create your account"}>
        {step === "code" ? `We sent a code to ${email.trim()}.` : undefined}
      </AuthHeading>

      {step === "details" ? (
        <form className="flex flex-col gap-4" onSubmit={sendCode} noValidate>
          <TextField
            isRequired
            isInvalid={errorFor("fullName") !== null}
            value={fullName}
            onChange={(value) => {
              setFullName(value);
              clear("fullName");
            }}
            autoFocus
          >
            <Label>Full name</Label>
            <Input className="h-9" autoComplete="name" />
            <FieldError>{errorFor("fullName")}</FieldError>
          </TextField>
          <TextField
            isRequired
            type="email"
            isInvalid={errorFor("email") !== null}
            value={email}
            onChange={(value) => {
              setEmail(value);
              clear("email");
            }}
          >
            <Label>Email</Label>
            <Input className="h-9" autoComplete="email" />
            <FieldError>{errorFor("email")}</FieldError>
          </TextField>
          <TermsAgreement
            agreed={agreed}
            onChange={(selected) => {
              setAgreed(selected);
              clear("consent");
            }}
            error={errorFor("consent")}
          />
          <Button type="submit" variant="primary" className="h-9 w-full" isPending={busy}>
            Email me a code
          </Button>
          <OrDivider />
          {google}
          <Button variant="ghost" className="h-9 w-full" onPress={onSignIn}>
            I already have an account
          </Button>
        </form>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={createAccount} noValidate>
          <TextField
            isRequired
            isInvalid={errorFor("code") !== null}
            value={code}
            onChange={(value) => {
              setCode(value);
              clear("code");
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
          <Button type="submit" variant="primary" className="h-9 w-full" isPending={busy}>
            Create account
          </Button>
          <Button variant="ghost" className="h-9 w-full" isDisabled={busy} onPress={sendNewCode}>
            Send a new code
          </Button>
        </form>
      )}

      {formError ? (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      ) : null}
    </AuthCard>
  );
}
