import {
  activeFundingsFor,
  formatDayMonthYear,
  formatLastVisit,
  lastVisit,
  resolvedFieldGroups,
  type FundingType,
  type Patient,
  type PatientFunding,
  type PracticeSettings,
  type Visit,
} from "@kineo/shared";

/**
 * The quiet line under a person's name, from what the practice keeps about them:
 * "Room 12 · East wing · since 14 Mar 2024" for a care home, "Last visit today · Knee
 * rehab, ACL" for a clinic.
 */
export function patientSubtitle(
  patient: Pick<Patient, "id" | "reasonForVisit" | "profileDetails">,
  settings: PracticeSettings,
  visits: readonly Pick<Visit, "patientId" | "visitDate" | "createdAt">[],
  today: string,
): string {
  const groups = resolvedFieldGroups(settings);
  const stay = patient.profileDetails;
  const last = lastVisit(visits, patient.id);
  return [
    groups.includes("room") && stay.room ? `Room ${stay.room}` : null,
    groups.includes("room") && stay.wing ? `${stay.wing} wing` : null,
    groups.includes("stay_dates") && stay.admittedOn
      ? `since ${formatDayMonthYear(stay.admittedOn)}`
      : null,
    groups.includes("reason") && last ? formatLastVisit(last.visitDate, today) : null,
    groups.includes("reason") ? patient.reasonForVisit : null,
  ]
    .filter((part): part is string => part !== null && part !== "")
    .join(" · ");
}

/** A person's fundings that apply today, each with its type; one without a type is left out. */
export function activeFundingsWithType(
  patientId: string,
  patientFundings: readonly PatientFunding[],
  fundingTypes: readonly FundingType[],
  today: string,
): { funding: PatientFunding; type: FundingType }[] {
  return activeFundingsFor(patientId, [...patientFundings], today).flatMap((funding) => {
    const type = fundingTypes.find((candidate) => candidate.id === funding.fundingTypeId);
    return type ? [{ funding, type }] : [];
  });
}
