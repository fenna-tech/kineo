import {
  formatDayMonthYear,
  formatFundingPeriod,
  fundingEndedOn,
  endedFundingsFor,
  personWords,
  resolvedFieldGroups,
  resolvedPersonTerm,
  withPracticeFields,
  type FundingType,
  type Patient,
  type PatientFunding,
  type PracticeSettings,
} from "@kineo/shared";
import { Button } from "heroui-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FundingChip } from "@/components/funding-chip";
import { openPatientFunding } from "@/components/open-funding";
import { Text } from "@/components/text";
import { useThemeColors } from "@/theme/theme-colors";

/** Whole years between a date of birth and today (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, today: string): number {
  const [by = 0, bm = 0, bd = 0] = dateOfBirth.split("-").map(Number);
  const [ty = 0, tm = 0, td = 0] = today.split("-").map(Number);
  const hadBirthday = tm > bm || (tm === bm && td >= bd);
  return ty - by - (hadBirthday ? 0 : 1);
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
    <View
      accessibilityLabel={title}
      className="gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <View className="min-h-8 flex-row items-center justify-between gap-2">
        <Text accessibilityRole="header" className="font-semibold text-[15px] text-foreground">
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string | null | undefined }) {
  const text = (value ?? "").trim();
  return (
    <View className="gap-0.5">
      <Text className="text-[13px] text-muted">{label}</Text>
      <Text className={`text-[15px] ${text === "" ? "text-muted" : "text-foreground"}`}>
        {text === "" ? "—" : text}
      </Text>
    </View>
  );
}

/**
 * The Details tab: what the practice keeps about a person (the fields it picked), their contacts, who they're billed through, and custom fields.
 */
export function PatientDetails({
  patient,
  settings,
  activeFundings,
  patientFundings,
  fundingTypes,
  today,
  onEdit,
}: {
  patient: Patient;
  settings: PracticeSettings;
  activeFundings: { funding: PatientFunding; type: FundingType }[];
  patientFundings: readonly PatientFunding[];
  fundingTypes: readonly FundingType[];
  today: string;
  onEdit: () => void;
}) {
  const colors = useThemeColors();
  const groups = resolvedFieldGroups(settings);
  // The practice's own fields show on everyone, empty until filled in.
  const customDetails = withPracticeFields(patient.customDetails, settings.customFields);
  const words = personWords(resolvedPersonTerm(settings));
  const has = (group: (typeof groups)[number]) => groups.includes(group);
  const details = patient.profileDetails;
  const contacts = details.contacts ?? [];
  const roomAndWing = [details.room, details.wing]
    .filter((part): part is string => part !== undefined && part.trim() !== "")
    .join(" · ");
  const ended = endedFundingsFor(patient.id, [...patientFundings], today).flatMap((funding) => {
    const type = fundingTypes.find((candidate) => candidate.id === funding.fundingTypeId);
    return type ? [{ funding, type }] : [];
  });
  const editButton = (
    <Button variant="ghost" className="-mr-3 min-h-11" onPress={onEdit}>
      Edit
    </Button>
  );

  return (
    <View className="gap-4">
      <Card title="Details" action={editButton}>
        {has("room") ? <Fact label="Room and wing" value={roomAndWing} /> : null}
        {has("stay_dates") && details.admittedOn ? (
          <Fact label="Admitted" value={formatDayMonthYear(details.admittedOn)} />
        ) : null}
        {has("date_of_birth") && details.dateOfBirth ? (
          <Fact
            label="Date of birth"
            value={`${formatDayMonthYear(details.dateOfBirth)} · ${ageOn(details.dateOfBirth, today)}`}
          />
        ) : null}
        {has("care_level") && details.careLevel ? (
          <Fact label="Care level" value={details.careLevel} />
        ) : null}
        {has("reason") ? <Fact label="Reason for visit" value={patient.reasonForVisit} /> : null}
        {has("child_parents") && patient.isChild ? (
          <Fact label="Parents" value={patient.parentNames.join(", ")} />
        ) : null}
        {has("contact") ? (
          <>
            <Fact label="Phone" value={patient.phone} />
            <Fact label="Email" value={patient.email} />
          </>
        ) : null}
      </Card>

      {has("contacts") && contacts.length > 0 ? (
        <Card title={words.singular === "resident" ? "Family and POA" : "Contacts"}>
          {contacts.map((contact, index) => {
            const role = [contact.relationship, contact.poa === true ? "Power of attorney" : ""]
              .filter((part): part is string => part !== undefined && part.trim() !== "")
              .join(" · ");
            const reach = [contact.phone, contact.email]
              .filter((part): part is string => part !== undefined && part.trim() !== "")
              .join(" · ");
            return (
              <View
                key={contact.id}
                className={`gap-0.5 ${index > 0 ? "border-t border-separator pt-3" : ""}`}
              >
                <Text className="font-medium text-[15px] text-foreground">{contact.name}</Text>
                {role === "" ? null : <Text className="text-[13px] text-muted">{role}</Text>}
                {reach === "" ? null : <Text className="text-sm text-foreground">{reach}</Text>}
              </View>
            );
          })}
        </Card>
      ) : null}

      <Card title="Billing">
        {activeFundings.length === 0 ? (
          <View className="gap-1">
            <FundingChip variant="selfPay" label="Self-pay" />
            <Text className="text-sm text-muted">Invoices go to {patient.fullName}.</Text>
          </View>
        ) : (
          activeFundings.map(({ funding, type }) => {
            const shown = type.details
              .filter((detail) => detail.showOnInvoice)
              .map((detail) => ({
                label: detail.label,
                value: (funding.detailValues[detail.id] ?? "").trim(),
              }))
              .find((detail) => detail.value !== "");
            const period = formatFundingPeriod(funding.periodStart, funding.periodEnd);
            return (
              <View key={funding.id} accessibilityLabel={type.name} className="gap-1">
                <View className="flex-row items-center justify-between gap-2">
                  <FundingChip variant="funding" label={type.name} />
                  <Button
                    variant="ghost"
                    className="-mr-3 min-h-11"
                    accessibilityLabel={`Edit ${type.name}`}
                    onPress={() => openPatientFunding(patient.id, funding.id)}
                  >
                    Edit
                  </Button>
                </View>
                {shown ? (
                  <Text className="text-[15px] text-foreground">
                    {shown.label}{" "}
                    <Text className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                      {shown.value}
                    </Text>
                  </Text>
                ) : null}
                {period ? <Text className="text-sm text-muted">{period}</Text> : null}
              </View>
            );
          })
        )}
        {ended.map(({ funding, type }) => {
          const endedOn = fundingEndedOn(funding, today);
          return (
            <View
              key={funding.id}
              className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1"
            >
              <Text className="shrink text-sm text-muted">{type.name}</Text>
              <FundingChip
                variant="ended"
                label={endedOn ? `Ended ${formatDayMonthYear(endedOn)}` : "Ended"}
              />
            </View>
          );
        })}
        {has("funding_source") && details.fundingSource ? (
          <Fact label="Funding source" value={details.fundingSource} />
        ) : null}
        <View className="-mx-4 border-t border-separator px-1">
          <Button
            variant="ghost"
            className="min-h-11 self-start"
            accessibilityLabel="Add funding"
            onPress={() => openPatientFunding(patient.id)}
          >
            <Svg width={16} height={16} viewBox="0 0 16 16" fill="none" accessibilityElementsHidden>
              <Path
                d="M8 3v10M3 8h10"
                stroke={colors.primaryStrong}
                strokeWidth={1.7}
                strokeLinecap="round"
              />
            </Svg>
            <Button.Label>Add funding</Button.Label>
          </Button>
        </View>
      </Card>

      {customDetails.length > 0 ? (
        <Card title="Custom fields">
          {customDetails.map((detail) => (
            <Fact key={detail.id} label={detail.label} value={detail.value} />
          ))}
        </Card>
      ) : null}
    </View>
  );
}
