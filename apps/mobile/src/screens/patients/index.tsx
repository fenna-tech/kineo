import { personWords, resolvedPersonTerm } from "@kineo/shared";
import { router } from "expo-router";
import { Button, SearchField } from "heroui-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FundingChip } from "@/components/funding-chip";
import { PatientRow } from "@/components/patient-row";
import { Screen } from "@/components/screen";
import { Text } from "@/components/text";
import { ListSkeleton } from "@/components/skeletons";
import { PracticeGate, usePracticeData } from "@/data/practice-data";
import { activeFundingsWithType } from "@/screens/patient/summary";
import { useThemeColors } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";
import { patientList } from "@/utils/patient-list";

function addPatient(name?: string): void {
  router.navigate(name ? { pathname: "/patient/new", params: { name } } : "/patient/new");
}

/** The round "+" beside the title. */
function AddButton({ label }: { label: string }) {
  const colors = useThemeColors();
  return (
    <Button
      isIconOnly
      accessibilityLabel={label}
      className="size-11 rounded-full"
      onPress={() => addPatient()}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
        <Path
          d="M12 5v14M5 12h14"
          stroke={colors.onPrimary}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </Svg>
    </Button>
  );
}

/**
 * Patients (or Residents, Clients): everyone A–Z in one card, each with who they're
 * billed through, narrowed as you type. The "+" adds someone new.
 */
function PatientsScreen({ today = new Date() }: { today?: Date }) {
  const { patients, settings, patientFundings, fundingTypes } = usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const [query, setQuery] = useState("");
  const listed = useMemo(() => patientList(patients, query), [patients, query]);
  const typed = query.trim();
  const todayDate = localDate(today);

  return (
    <Screen title={words.Plural} aside={<AddButton label={`Add ${words.singular}`} />}>
      <SearchField value={query} onChange={setQuery}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder="Search" accessibilityLabel={`Search ${words.plural}`} />
          <SearchField.ClearButton accessibilityLabel="Clear search" />
        </SearchField.Group>
      </SearchField>

      {listed.length > 0 ? (
        <View
          accessibilityLabel={words.Plural}
          className="overflow-hidden rounded-lg border border-border bg-surface"
        >
          {listed.map((patient, index) => {
            const fundings = activeFundingsWithType(
              patient.id,
              patientFundings,
              fundingTypes,
              todayDate,
            );
            const first = fundings[0];
            return (
              <PatientRow
                key={patient.id}
                patient={patient}
                first={index === 0}
                trailing={
                  first ? (
                    <FundingChip variant="funding" label={first.type.name} />
                  ) : (
                    <FundingChip variant="selfPay" label="Self-pay" />
                  )
                }
              />
            );
          })}
        </View>
      ) : typed === "" ? (
        <View className="gap-1">
          <Text className="font-medium text-foreground">No {words.plural} yet</Text>
          <Text className="text-sm text-muted">Add the first person you're seeing.</Text>
        </View>
      ) : (
        <View className="items-start gap-2">
          <Text className="text-sm text-muted">
            No {words.plural} match “{typed}”.
          </Text>
          {/* A long name wraps inside the button, which grows with it. */}
          <Button
            variant="secondary"
            className="h-auto min-h-11 max-w-full py-2"
            onPress={() => addPatient(typed)}
          >
            <Button.Label className="shrink">
              Add “{typed}” as a new {words.singular}
            </Button.Label>
          </Button>
        </View>
      )}
    </Screen>
  );
}

/** Patients, behind a skeleton in its shape until the practice has been read. */
export function Patients({ today }: { today?: Date }) {
  return (
    <PracticeGate
      skeleton={(showBlocks) => (
        <ListSkeleton title="Patients" label="Loading patients" showBlocks={showBlocks} />
      )}
    >
      <PatientsScreen {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
