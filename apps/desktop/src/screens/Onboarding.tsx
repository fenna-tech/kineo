import { Heart, Picture, Pulse } from "@gravity-ui/icons";
import { Button, Description, Input, Label, TextField } from "@heroui/react";
import {
  LOGO_TYPES,
  MAX_DRAFT_DAY,
  MIN_DRAFT_DAY,
  PRACTICE_PROFILES,
  PRACTICE_TYPES,
  buildInvoiceNumber,
  localDateString,
  nextInvoiceNumber,
  personWords,
  profileErrors,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type PracticeType,
  type ProfileFieldKey,
  type ProfileFields,
} from "@kineo/shared";
import { useRef, useState, type ReactNode } from "react";
import { PendingButton } from "../components/PendingButton";
import { notify } from "../components/Toasts";
import { userMessage } from "../components/userMessage";
import { Wordmark } from "../components/Wordmark";
import { usePracticeData, useStore } from "../data/PracticeStoreProvider";
import { useLogoSrc } from "../data/useLogoSrc";

const STEPS = 3;

/** One small icon per practice type; currentColor, so it follows the card's colours. */
function BuildingIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3.5 14V2.5h9V14M2 14h12M6 5.5h1M9 5.5h1M6 8.5h1M9 8.5h1M7 14v-2.5h2V14" />
    </svg>
  );
}

const TYPE_ICONS: Record<PracticeType, ReactNode> = {
  physio: <Pulse width={18} height={18} aria-hidden />,
  care_home: <BuildingIcon />,
  support_worker: <Heart width={18} height={18} aria-hidden />,
};

const FIELD_GROUP_TEXT: Record<PatientFieldGroup, string> = {
  reason: "reason for visit",
  child_parents: "parent details for children",
  contact: "contact details",
  custom: "your own fields",
  room: "room",
  stay_dates: "admission date",
  funding_source: "funding source",
  contacts: "family or POA contact",
};

const PAYER_TEXT: Record<BillingPayer, string> = {
  patient: "the person",
  family: "family",
  funder: "an agency or funder",
  facility: "the facility",
};

const FREQUENCY_LABELS: Record<InvoiceFrequency, string> = {
  per_visit: "Per visit",
  monthly: "Monthly",
  fortnightly: "Fortnightly",
};

const FREQUENCY_TEXT: Record<InvoiceFrequency, string> = {
  per_visit: "Each visit gets its own invoice.",
  monthly: "Monthly gathers every day of care into one invoice per {singular}.",
  fortnightly: "Fortnightly gathers two weeks of care into one invoice per {singular}.",
};

const NAME_LABEL: Record<PracticeType, string> = {
  physio: "Clinic name",
  care_home: "Care home name",
  support_worker: "Practice name",
};

const PROFILE_ROWS: readonly { key: ProfileFieldKey; wide: boolean }[] = [
  { key: "clinicName", wide: false },
  { key: "fullName", wide: false },
  { key: "title", wide: false },
  { key: "phone", wide: false },
  { key: "address", wide: true },
];

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1] ?? ""}`;
}

function ordinal(day: number): string {
  const last = day % 10;
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const suffix = teen ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
  return `${day}${suffix}`;
}

/** The people word for a practice type; "patient" payers read as that word. */
function termFor(practiceType: PracticeType): PersonTerm {
  return PRACTICE_PROFILES[practiceType].personTerm;
}

function payerLabel(payer: BillingPayer, term: PersonTerm): string {
  if (payer === "patient") return personWords(term).Singular;
  if (payer === "family") return "Family or POA";
  if (payer === "funder") return "Agency or funder";
  return "Facility";
}

function payerDescription(payer: BillingPayer, term: PersonTerm): string {
  const singular = personWords(term).singular;
  if (payer === "patient") return `Billed to the ${singular}'s own address.`;
  if (payer === "family") return `Billed to the ${singular}'s family or power of attorney.`;
  if (payer === "funder") return "Health authority, VAC, insurer or another agency.";
  return "Bill another facility, for example for respite or transfers.";
}

const PAYERS: readonly BillingPayer[] = ["patient", "family", "funder", "facility"];
const FREQUENCIES: readonly InvoiceFrequency[] = ["per_visit", "monthly", "fortnightly"];
const DRAFT_DAYS = Array.from(
  { length: MAX_DRAFT_DAY - MIN_DRAFT_DAY + 1 },
  (_, index) => MIN_DRAFT_DAY + index,
);

/** What differs for the chosen kind of practice, built from its profile. */
function changesFor(practiceType: PracticeType) {
  const profile = PRACTICE_PROFILES[practiceType];
  const words = personWords(profile.personTerm);
  const frequency =
    profile.invoiceFrequency === "per_visit"
      ? "An invoice for each visit"
      : sentence(FREQUENCY_LABELS[profile.invoiceFrequency].toLowerCase());
  return [
    {
      icon: "people",
      title: `People are called ${words.plural}`,
      text: `Search, lists and invoices all say "${words.singular}".`,
    },
    {
      icon: "fields",
      title: `${words.Singular} fields`,
      text: `${sentence(joinList(profile.fieldGroups.map((group) => FIELD_GROUP_TEXT[group])))}.`,
    },
    {
      icon: "templates",
      title: "Note templates",
      text: `${sentence(joinList(profile.templates.map((template) => template.name.toLowerCase())))}.`,
    },
    {
      icon: "invoices",
      title: "Invoices",
      text: `${frequency}, billed to ${joinList(profile.billingPayers.map((payer) => (payer === "patient" ? `the ${words.singular}` : PAYER_TEXT[payer])))}.`,
    },
  ];
}

const ROW_ICON_PATHS: Record<string, string> = {
  people:
    "M5.5 7a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5ZM1.5 13.5c0-2.2 1.8-4 4-4s4 1.8 4 4M11 6.5a1.75 1.75 0 1 0 0-3.5M12 9.7c1.4.4 2.5 1.7 2.5 3.8",
  fields: "M3.5 2h9v12h-9zM6 5.5h4M6 8h4M6 10.5h2.5",
  templates: "M2.5 13.5l.5-3L11 2.5l2.5 2.5L5.5 13zM9.5 4l2.5 2.5",
  invoices:
    "M2.5 7.5V6a2 2 0 0 1 2-2h8M10.5 2l2 2-2 2M13.5 8.5V10a2 2 0 0 1-2 2h-8M5.5 14l-2-2 2-2",
};

function RowIcon({ name }: { name: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 shrink-0 text-accent"
      aria-hidden
    >
      <path d={ROW_ICON_PATHS[name] ?? ""} />
    </svg>
  );
}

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

/** First sign-in for a new account: kind of practice, details for invoices, how they bill. */
export function Onboarding() {
  const store = useStore();
  const { profile, settings, invoices, invoiceStyle } = usePracticeData();
  const [step, setStep] = useState(1);
  const [practiceType, setPracticeType] = useState<PracticeType>(
    PRACTICE_TYPES.includes(settings.practiceType) ? settings.practiceType : "physio",
  );
  const [fields, setFields] = useState<ProfileFields>(() => ({
    fullName: { ...profile.fullName },
    title: { ...profile.title },
    clinicName: { ...profile.clinicName },
    address: { ...profile.address },
    phone: { ...profile.phone },
  }));
  const [payers, setPayers] = useState<readonly BillingPayer[]>(
    PRACTICE_PROFILES[practiceType].billingPayers,
  );
  const [frequency, setFrequency] = useState<InvoiceFrequency>(
    PRACTICE_PROFILES[practiceType].invoiceFrequency,
  );
  const [draftDay, setDraftDay] = useState(settings.draftDay);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const logoSrc = useLogoSrc(invoiceStyle.logoPath);

  const profileInfo = PRACTICE_PROFILES[practiceType];
  const term = termFor(practiceType);
  const words = personWords(term);

  function choosePracticeType(next: PracticeType) {
    setPracticeType(next);
    // The payer and invoice defaults follow the kind of practice until step 3 is changed.
    setPayers(PRACTICE_PROFILES[next].billingPayers);
    setFrequency(PRACTICE_PROFILES[next].invoiceFrequency);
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
      setError(`Choose at least one payer, or go back and pick a different kind of practice.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await store.completeOnboarding({
        practiceType,
        personTerm: null,
        patientFieldGroups: null,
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
            <Heading title="What kind of practice is this?">
              Kineō will use the right words, fields and invoice setup. Everything stays available,
              and you can change this later in Settings.
            </Heading>
            <div
              role="radiogroup"
              aria-label="Kind of practice"
              className="grid grid-cols-3 gap-4 max-[900px]:grid-cols-1"
            >
              {PRACTICE_TYPES.map((type) => {
                const selected = type === practiceType;
                return (
                  <label
                    key={type}
                    className={`relative flex cursor-pointer flex-col gap-3 rounded-lg p-5 ${FOCUS_RING} ${selected ? "border-2 border-accent bg-accent-soft p-[19px]" : "border border-border bg-surface"}`}
                  >
                    <input
                      type="radio"
                      name="practice-type"
                      className="sr-only"
                      checked={selected}
                      onChange={() => choosePracticeType(type)}
                    />
                    <span className="flex items-start justify-between">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-default text-accent">
                        {TYPE_ICONS[type]}
                      </span>
                      <Check checked={selected} round />
                    </span>
                    <span className="text-base font-semibold">{PRACTICE_PROFILES[type].label}</span>
                    <span className="text-muted">{PRACTICE_PROFILES[type].description}</span>
                  </label>
                );
              })}
            </div>
            <section className={CARD} aria-labelledby="changes-heading">
              <h2 id="changes-heading" className="text-base font-semibold">
                Here's what changes for a {profileInfo.label.toLowerCase()}
              </h2>
              <ul className="flex flex-col gap-3">
                {changesFor(practiceType).map((row) => (
                  <li key={row.icon} className="flex gap-3">
                    <RowIcon name={row.icon} />
                    <div>
                      <p className="font-medium">{row.title}</p>
                      <p className="text-muted">{row.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <Footer>
              <span />
              <Button variant="primary" className="h-9" onPress={() => go(2)}>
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
                      ? NAME_LABEL[practiceType]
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
            <fieldset className={CARD}>
              <legend className="sr-only">Who usually pays?</legend>
              <h2 className="text-base font-semibold" aria-hidden>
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
                        <span className="font-medium">{payerLabel(payer, term)}</span>
                        <span className="text-xs text-muted">{payerDescription(payer, term)}</span>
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
