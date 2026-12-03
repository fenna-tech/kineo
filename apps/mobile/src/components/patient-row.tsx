import { initials, type Patient } from "@kineo/shared";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useThemeColors } from "@/theme/theme-colors";
import { Text } from "./text";

/** Opens a patient's screen, on top of whichever tab you're in. */
export function openPatient(patientId: string): void {
  router.navigate({ pathname: "/patient/[id]", params: { id: patientId } });
}

/** The "›" at the end of a row that opens something. */
export function Chevron() {
  const colors = useThemeColors();
  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path
        d="M9 6l6 6-6 6"
        stroke={colors.text}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** A person's initials in a quiet circle, beside their name in Recent. */
export function InitialsAvatar({ fullName }: { fullName: string }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="size-9 items-center justify-center rounded-full bg-default"
    >
      <Text className="text-[13px] font-medium text-muted">{initials(fullName)}</Text>
    </View>
  );
}

/**
 * A person in a list card: their name and a quiet line under it (reason for visit,
 * or when they were last seen), with an avatar before it and a chip or chevron after
 * it. Tap to open them. Rows after the first get a divider.
 */
export function PatientRow({
  patient,
  detail,
  leading,
  trailing,
  first = true,
  label,
}: {
  patient: Pick<Patient, "id" | "fullName" | "reasonForVisit">;
  /** The line under the name; the reason for visit when left out. */
  detail?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** The first row in its card has no divider above it. */
  first?: boolean;
  /** What a screen reader says, when the name alone isn't enough. */
  label?: string;
}) {
  const line = detail === undefined ? patient.reasonForVisit : detail;
  return (
    <Pressable
      accessibilityRole="button"
      {...(label ? { accessibilityLabel: label } : {})}
      onPress={() => openPatient(patient.id)}
      className={`min-h-15 flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${
        first ? "" : "border-t border-separator"
      }`}
    >
      {leading}
      <View className="flex-1 gap-0.5">
        <Text className="font-medium text-[15px] text-foreground">{patient.fullName}</Text>
        {line ? <Text className="text-[13px] text-muted">{line}</Text> : null}
      </View>
      {trailing}
    </Pressable>
  );
}
