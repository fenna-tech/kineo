import { Button } from "@heroui/react";
import {
  formatDayMonthYear,
  formatPhone,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  withPracticeFields,
  type FundingType,
  type Patient,
  type PatientFunding,
  type PracticeSettings,
  ageOn,
  ordinal,
} from "@kineo/shared";
import type { ReactNode } from "react";
import { FundingChip } from "./FundingChip";

/** "Monthly · draft on the 1st", "Per visit" or "Every two weeks". */
export function scheduleLabel(settings: PracticeSettings): string {
  if (settings.invoiceFrequency === "monthly") {
    return `Monthly · draft on the ${ordinal(settings.draftDay)}`;
  }
  return settings.invoiceFrequency === "fortnightly" ? "Every two weeks" : "Per visit";
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5"
    >
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Fact({
  label,
  value,
  truncate = false,
  onAdd,
}: {
  label: string;
  value: string | null | undefined;
  /** One line with an ellipsis, the whole value on hover (emails, which mustn't split mid-word). */
  truncate?: boolean;
  onAdd?: (() => void) | undefined;
}) {
  const text = (value ?? "").trim();
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={`text-sm ${truncate ? "truncate" : "[overflow-wrap:anywhere]"}`}>
        {text !== "" ? (
          truncate ? (
            <span title={text}>{text}</span>
          ) : (
            text
          )
        ) : onAdd ? (
          <Button
            variant="ghost"
            className="-ml-3 h-8 text-accent"
            aria-label={`Add ${label.toLowerCase()}`}
            onPress={onAdd}
          >
            Add
          </Button>
        ) : (
          <span className="text-muted">{"—"}</span>
        )}
      </dd>
    </div>
  );
}

interface PatientFactsProps {
  patient: Patient;
  settings: PracticeSettings;
  activeFundings: { funding: PatientFunding; type: FundingType }[];
  today: string;
  /** Opens the details dialog. */
  onEdit: () => void;
  /** Goes to the funding tab, where fundings are added, edited and ended. */
  onFunding: () => void;
}

/** The facts column of a patient: details, contacts, funding and billing, custom fields. */
export function PatientFacts({
  patient,
  settings,
  activeFundings,
  today,
  onEdit,
  onFunding,
}: PatientFactsProps) {
  const groups = resolvedFieldGroups(settings);
  const words = personWords(resolvedPersonTerm(settings));
  const details = patient.profileDetails;
  const has = (group: (typeof groups)[number]) => groups.includes(group);
  const contacts = details.contacts ?? [];
  const dateOfBirth = details.dateOfBirth
    ? `${formatDayMonthYear(details.dateOfBirth)} · ${ageOn(details.dateOfBirth, today)}`
    : null;
  const roomAndWing = [details.room, details.wing]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join(" · ");

  const billContact = contacts.find((contact) => contact.billTo === true);
  const recipient = activeFundings[0]?.type.recipientName.trim() ?? "";
  const billTo = billContact
    ? `${billContact.name}${billContact.poa === true ? " (POA)" : ""}`
    : recipient !== ""
      ? recipient
      : patient.fullName;

  // The practice's own fields show on everyone, empty until filled in.
  const customDetails = withPracticeFields(patient.customDetails, settings.customFields);

  return (
    <div className="flex flex-col gap-4">
      <Card title="Details">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {has("room") ? <Fact label="Room and wing" value={roomAndWing} onAdd={onEdit} /> : null}
          {has("stay_dates") ? (
            <Fact
              label="Admitted"
              value={details.admittedOn ? formatDayMonthYear(details.admittedOn) : null}
              onAdd={onEdit}
            />
          ) : null}
          {has("date_of_birth") ? (
            <Fact label="Date of birth" value={dateOfBirth} onAdd={onEdit} />
          ) : null}
          {has("care_level") ? (
            <Fact label="Care level" value={details.careLevel} onAdd={onEdit} />
          ) : null}
          {has("reason") ? (
            <div className="col-span-2">
              <Fact label="Reason for visit" value={patient.reasonForVisit} onAdd={onEdit} />
            </div>
          ) : null}
          {has("child_parents") && patient.isChild ? (
            <div className="col-span-2">
              <Fact label="Parents" value={patient.parentNames.join(", ")} onAdd={onEdit} />
            </div>
          ) : null}
          {has("contact") ? (
            <>
              <Fact
                label="Phone"
                value={patient.phone && formatPhone(patient.phone)}
                onAdd={onEdit}
              />
              <Fact label="Email" value={patient.email} truncate onAdd={onEdit} />
            </>
          ) : null}
        </dl>
      </Card>

      {has("contacts") ? (
        <Card
          title={words.singular === "resident" ? "Family and POA" : "Contacts"}
          action={
            <Button variant="ghost" className="-mr-3 h-8" onPress={onEdit}>
              {contacts.length === 0 ? "Add" : "Edit"}
            </Button>
          }
        >
          {contacts.length === 0 ? (
            <p className="text-sm text-muted">{"—"}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-separator">
              {contacts.map((contact) => {
                const role = [contact.relationship, contact.poa === true ? "Power of attorney" : ""]
                  .filter((part): part is string => part !== undefined && part.trim() !== "")
                  .join(" · ");
                const reach = [contact.phone, contact.email]
                  .filter((part): part is string => part !== undefined && part.trim() !== "")
                  .join(" · ");
                return (
                  <li
                    key={contact.id}
                    className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="text-sm font-medium">{contact.name}</span>
                    {role === "" ? null : <span className="text-[13px] text-muted">{role}</span>}
                    {reach === "" ? null : <span className="text-sm">{reach}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      <Card
        title="Funding and billing"
        action={
          <Button variant="ghost" className="-mr-3 h-8" onPress={onFunding}>
            Edit
          </Button>
        }
      >
        <div className="flex flex-wrap gap-2">
          {activeFundings.length === 0 ? (
            <FundingChip variant="selfPay" label="Self-pay" />
          ) : (
            activeFundings.map(({ funding, type }) => (
              <FundingChip key={funding.id} variant="funding" label={type.name} />
            ))
          )}
        </div>
        <dl className="flex flex-col gap-3">
          {has("funding_source") ? (
            <Fact label="Funding source" value={details.fundingSource} onAdd={onEdit} />
          ) : null}
          <Fact label="Bill to" value={billTo} />
          <Fact label="Schedule" value={scheduleLabel(settings)} />
        </dl>
      </Card>

      {customDetails.length > 0 ? (
        <Card title="Custom fields">
          <dl className="flex flex-col gap-3">
            {customDetails.map((detail) => (
              <Fact key={detail.id} label={detail.label} value={detail.value} onAdd={onEdit} />
            ))}
          </dl>
        </Card>
      ) : null}
    </div>
  );
}
