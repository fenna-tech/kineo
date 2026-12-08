import { Picture } from "@gravity-ui/icons";
import { Button, Description, Input, Label, TextField } from "@heroui/react";
import {
  LOGO_TYPES,
  MAX_DRAFT_DAY,
  DEFAULT_FIELD_GROUPS,
  MIN_DRAFT_DAY,
  PATIENT_FIELD_CHOICES,
  buildInvoiceNumber,
  localDateString,
  nextInvoiceNumber,
  patientFieldGroupSchema,
  checkCustomPersonTerm,
  choiceWords,
  personTermSchema,
  personWords,
  profileErrors,
  resolvedPersonTerm,
  type CustomPersonTermInput,
  type PersonWords,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type ProfileFieldKey,
  type ProfileFields,
  FREQUENCY_LABELS,
  ordinal,
  payerLabel,
  PAYERS,
  FREQUENCIES,
} from "@kineo/shared";
import { useRef, useState, type ReactNode } from "react";
import {
  CustomPersonTermFields,
  type CustomPersonTermErrors,
} from "../components/CustomPersonTermFields";
import { PendingButton } from "../components/PendingButton";
import { notify } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { Wordmark } from "../components/Wordmark";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import { useLogoSrc } from "../data/useLogoSrc";

const STEPS = 3;

const FREQUENCY_TEXT: Record<InvoiceFrequency, string> = {
  per_visit: "Each visit gets its own invoice.",
  monthly: "Monthly gathers every day of care into one invoice per {singular}.",
  fortnightly: "Fortnightly gathers two weeks of care into one invoice per {singular}.",
};

const PROFILE_ROWS: readonly { key: ProfileFieldKey; wide: boolean }[] = [
  { key: "clinicName", wide: false },
  { key: "fullName", wide: false },
  { key: "title", wide: false },
  { key: "phone", wide: false },
  { key: "address", wide: true },
];

function payerDescription(payer: BillingPayer, words: PersonWords): string {
  const singular = words.singular;
  if (payer === "patient") return `Billed to the ${singular}'s own address.`;
  if (payer === "family") return `Billed to the ${singular}'s family or power of attorney.`;
  if (payer === "funder") return "Health authority, VAC, insurer or another agency.";
  return "Bill another facility, for example for respite or transfers.";
}

const DRAFT_DAYS = Array.from(
  { length: MAX_DRAFT_DAY - MIN_DRAFT_DAY + 1 },
  (_, index) => MIN_DRAFT_DAY + index,
);

function Check({ checked, round }: { checked: boolean; round: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex size-5 shrink-0 items-center justify-center border-2 ${round ? "rounded-full" : "rounded-md"} ${checked ? "border-accent bg-accent text-accent-foreground" : "border-border bg-surface"}`}
    >
      {checked ? (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor">
          <path d="M2.5 6.2l2.4 2.3 4.6-5" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      ) : null}
    </span>
  );
}

const CARD = "flex flex-col gap-4 rounded-lg border border-border bg-surface p-6";
const FOCUS_RING = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus";

/** First sign-in for a new account: who they see, details for invoices, how they bill. */
export function Onboarding() {
  const store = useStore();
  const { profile, settings, invoices, invoiceStyle } = usePracticeData();
  const [step, setStep] = useState(1);
  const [term, setTerm] = useState<PersonTerm>(resolvedPersonTerm(settings));
  // The practice's own words while Other is picked; kept when switching away and back.
  const [custom, setCustom] = useState<CustomPersonTermInput | null>(settings.customPersonTerm);
  const [lastCustom, setLastCustom] = useState<CustomPersonTermInput>(
    settings.customPersonTerm ?? { singular: "", plural: "" },
  );
  const [customErrors, setCustomErrors] = useState<CustomPersonTermErrors | null>(null);
  const [groups, setGroups] = useState<readonly PatientFieldGroup[]>(
    settings.patientFieldGroups ?? DEFAULT_FIELD_GROUPS,
  );
  const [fields, setFields] = useState<ProfileFields>(() => ({
    fullName: { ...profile.fullName },
    title: { ...profile.title },
    clinicName: { ...profile.clinicName },
    address: { ...profile.address },
    phone: { ...profile.phone },
  }));
  // A new practice starts as a clinic does: billed to the person or a funder.
  const [payers, setPayers] = useState<readonly BillingPayer[]>(["patient", "funder"]);
  const [frequency, setFrequency] = useState<InvoiceFrequency>(settings.invoiceFrequency);
  const [draftDay, setDraftDay] = useState(settings.draftDay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const logoSrc = useLogoSrc(invoiceStyle.logoPath);

  const words = choiceWords(term, custom);

  function chooseTerm(next: PersonTerm | "other") {
    setCustomErrors(null);
    if (next === "other") {
      setCustom(custom ?? lastCustom);
      return;
    }
    if (custom !== null) setLastCustom(custom);
    setCustom(null);
    setTerm(next);
  }

  function continueFromWords() {
    if (custom !== null) {
      const checked = checkCustomPersonTerm(custom);
      if (!checked.ok) {
        setCustomErrors(checked);
        return;
      }
      setCustom(checked.value);
    }
    go(2);
  }

  function toggleGroup(group: PatientFieldGroup) {
    setGroups((current) =>
      patientFieldGroupSchema.options.filter((option) =>
        option === group ? !current.includes(option) : current.includes(option),
      ),
    );
  }

  function go(next: number) {
    setError(null);
    setStep(next);
  }

  async function saveProfileStep() {
    const changed = (Object.keys(fields) as ProfileFieldKey[]).some(
      (key) => fields[key].value.trim() !== profile[key].value,
    );
    if (!changed) {
      go(3);
      return;
    }
    const [problem] = profileErrors(fields);
    if (problem) {
      setError(problem.message);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await store.saveProfile(fields);
      setStep(3);
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function finish() {
    if (payers.length === 0) {
      setError("Choose at least one payer.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await store.completeOnboarding({
        personTerm: term,
        customPersonTerm: custom,
        patientFieldGroups: groups,
        billingPayers: payers,
        invoiceFrequency: frequency,
        draftDay,
      });
      // The gate in App closes this screen as soon as the saved settings show.
      notify("You're all set");
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function chooseLogo(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setLogoError(null);
    try {
      const logoPath = await store.uploadLogo(file);
      await store.saveInvoiceStyle({
        accentColor: invoiceStyle.accentColor,
        font: invoiceStyle.font,
        headerLayout: invoiceStyle.headerLayout,
        footerNote: invoiceStyle.footerNote,
        logoPath,
        footerLogoPath: invoiceStyle.footerLogoPath,
        showMadeWith: invoiceStyle.showMadeWith,
      });
    } catch (caught) {
      const message = userMessage(caught);
      if (message === null) throw caught;
      setLogoError(message);
    } finally {
      setUploading(false);
    }
  }

  const firstInvoice = buildInvoiceNumber(
    settings.invoiceNumberFormat,
    nextInvoiceNumber(invoices, settings.invoiceNumberStart),
    localDateString(new Date()),
  );

  return (
    <main className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border px-8 py-5">
        <Wordmark size={22} />
        <span className="text-[13px] leading-[18px] font-medium text-muted">
          Step {step} of {STEPS}
        </span>
      </header>

      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-8 py-12">
        <div className="flex gap-1.5" aria-hidden>
          {Array.from({ length: STEPS }, (_, index) => (
            <span
              key={index}
              className={`h-1 flex-1 rounded-full ${index < step ? "bg-accent" : "bg-default"}`}
            />
          ))}
        </div>

        {step === 1 ? (
          <>
            <Heading title="Who do you see?">
              Pick what you call the people you see and the details you keep on each one. You can
              change these, and add your own fields, later in Settings.
            </Heading>
            <fieldset className={CARD} aria-labelledby="onboarding-term">
              <h2 id="onboarding-term" className="text-base font-semibold">
                People are called
              </h2>
              <div className="grid grid-cols-4 gap-3 max-[900px]:grid-cols-2">
                {[...personTermSchema.options, "other" as const].map((option) => {
                  const selected =
                    option === "other" ? custom !== null : custom === null && option === term;
                  return (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-4 ${FOCUS_RING} ${selected ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
                    >
                      <input
                        type="radio"
                        name="person-term"
                        className="sr-only"
                        checked={selected}
                        onChange={() => chooseTerm(option)}
                      />
                      <Check checked={selected} round />
                      <span className="font-medium">
                        {option === "other" ? "Other" : personWords(option).Plural}
                      </span>
                    </label>
                  );
                })}
              </div>
              {custom !== null ? (
                <CustomPersonTermFields
                  value={custom}
                  errors={customErrors}
                  autoFocus={custom.singular === ""}
                  onChange={(next) => {
                    setCustomErrors(null);
                    setCustom(next);
                  }}
                />
              ) : null}
            </fieldset>
            <fieldset className={CARD} aria-labelledby="onboarding-fields">
              <h2 id="onboarding-fields" className="text-base font-semibold">
                Fields on each {words.singular}
              </h2>
              <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
                {PATIENT_FIELD_CHOICES.map(({ group, label }) => {
                  const checked = groups.includes(group);
                  return (
                    <label
                      key={group}
                      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-4 py-2 ${FOCUS_RING} ${checked ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => toggleGroup(group)}
                      />
                      <Check checked={checked} round={false} />
                      <span className="font-medium">{label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <Footer>
              <span />
              <Button variant="primary" className="h-9" onPress={continueFromWords}>
                Continue
              </Button>
            </Footer>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Heading title="Tell us about your practice">
              This goes on your invoices. Fields shown on invoices are required before you can send
              one.
            </Heading>
            <form
              className={CARD}
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void saveProfileStep();
              }}
              id="onboarding-profile"
            >
              <div className="grid grid-cols-2 gap-x-4 gap-y-4 max-[900px]:grid-cols-1">
                {PROFILE_ROWS.map(({ key, wide }) => {
                  const label =
                    key === "clinicName"
                      ? "Clinic name"
                      : key === "fullName"
                        ? "Your name"
                        : key === "title"
                          ? "Title or role"
                          : key === "phone"
                            ? "Phone"
                            : "Address";
                  return (
                    <TextField
                      key={key}
                      className={wide ? "col-span-2 max-[900px]:col-span-1" : ""}
                      value={fields[key].value}
                      onChange={(value) =>
                        setFields((current) => ({
                          ...current,
                          [key]: { ...current[key], value },
                        }))
                      }
                    >
                      <Label>{label}</Label>
                      <Input className="h-10" autoComplete="off" />
                      {fields[key].showOnInvoice ? (
                        <Description className="text-xs">Shown on invoices.</Description>
                      ) : null}
                    </TextField>
                  );
                })}
              </div>
              <div className="flex items-center gap-4 pt-2">
                <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-default text-muted">
                  {logoSrc ? (
                    <img src={logoSrc} alt="Your logo" className="size-full object-contain" />
                  ) : (
                    <Picture width={20} height={20} aria-hidden />
                  )}
                </div>
                <div className="flex-1">
                  <p className="font-medium">Logo (optional)</p>
                  <p className="text-muted">
                    PNG, JPG or SVG up to 1 MB. Shown at the top of invoices.
                  </p>
                </div>
                <PendingButton
                  variant="secondary"
                  size="sm"
                  pending={uploading}
                  pendingLabel="Uploading…"
                  onPress={() => fileInput.current?.click()}
                >
                  Upload logo
                </PendingButton>
                <input
                  ref={fileInput}
                  type="file"
                  accept={LOGO_TYPES.join(",")}
                  aria-label="Choose a logo file"
                  className="sr-only"
                  onChange={(event) => {
                    void chooseLogo(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </div>
              {logoError ? (
                <p role="alert" className="text-sm text-danger">
                  {logoError}
                </p>
              ) : null}
            </form>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Footer>
              <Button variant="ghost" className="h-9" isDisabled={saving} onPress={() => go(1)}>
                Back
              </Button>
              <PendingButton
                type="submit"
                form="onboarding-profile"
                variant="primary"
                className="h-9"
                pending={saving}
                pendingLabel="Saving…"
              >
                Continue
              </PendingButton>
            </Footer>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Heading title="How do you bill?">
              We set these as defaults. Each {words.singular} can have their own payer and funding.
            </Heading>
            <fieldset className={CARD} aria-labelledby="onboarding-payers">
              <h2 id="onboarding-payers" className="text-base font-semibold">
                Who usually pays?
              </h2>
              <div className="grid grid-cols-2 gap-3 max-[900px]:grid-cols-1">
                {PAYERS.map((payer) => {
                  const checked = payers.includes(payer);
                  return (
                    <label
                      key={payer}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${FOCUS_RING} ${checked ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => {
                          setError(null);
                          setPayers((current) =>
                            current.includes(payer)
                              ? current.filter((item) => item !== payer)
                              : PAYERS.filter((item) => item === payer || current.includes(item)),
                          );
                        }}
                      />
                      <Check checked={checked} round={false} />
                      <span className="flex flex-col">
                        <span className="font-medium">{payerLabel(payer, custom ?? term)}</span>
                        <span className="text-xs text-muted">{payerDescription(payer, words)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <section className={CARD}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold">How often do you invoice?</h2>
                  <p className="text-muted">
                    {FREQUENCY_TEXT[frequency].replace("{singular}", words.singular)}
                  </p>
                </div>
                <div
                  role="radiogroup"
                  aria-label="How often you invoice"
                  className="flex shrink-0 rounded-lg bg-default p-0.5"
                >
                  {FREQUENCIES.map((option) => (
                    <label
                      key={option}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium ${FOCUS_RING} ${frequency === option ? "bg-surface shadow-surface" : "text-muted"}`}
                    >
                      <input
                        type="radio"
                        name="invoice-frequency"
                        className="sr-only"
                        checked={frequency === option}
                        onChange={() => setFrequency(option)}
                      />
                      {FREQUENCY_LABELS[option]}
                    </label>
                  ))}
                </div>
              </div>
              {frequency === "monthly" ? (
                <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
                  <div>
                    <label htmlFor="draft-day" className="font-medium">
                      Create drafts on
                    </label>
                    <p className="text-muted">
                      Drafts wait for you to check them. Nothing is sent automatically.
                    </p>
                  </div>
                  <select
                    id="draft-day"
                    className="h-9 rounded-lg border border-border bg-default px-3 text-sm"
                    value={draftDay}
                    onChange={(event) => setDraftDay(Number(event.currentTarget.value))}
                  >
                    {DRAFT_DAYS.map((day) => (
                      <option key={day} value={day}>
                        {ordinal(day)} of the month
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </section>

            <p className="rounded-lg bg-accent-soft px-4 py-3 text-accent-soft-foreground">
              Your first invoice will be {firstInvoice}. You can change numbering in Settings.
            </p>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Footer>
              <Button variant="ghost" className="h-9" isDisabled={saving} onPress={() => go(2)}>
                Back
              </Button>
              <PendingButton
                variant="primary"
                className="h-9"
                pending={saving}
                pendingLabel="Finishing…"
                onPress={() => void finish()}
              >
                Finish setup
              </PendingButton>
            </Footer>
          </>
        ) : null}
      </div>
    </main>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.3px]">{title}</h1>
      <p className="text-muted">{children}</p>
    </div>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-between">{children}</div>;
}
