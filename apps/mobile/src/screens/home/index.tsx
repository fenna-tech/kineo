import {
  countLabel,
  formatCad,
  formatDayMonth,
  homeGroups,
  invoiceTotals,
  lastVisit,
  personWords,
  profileErrors,
  readyPatients,
  recentRows,
  resolvedPersonTerm,
  searchPatients,
  type PersonWords,
} from "@kineo/shared";
import { router } from "expo-router";
import { Button, SearchField } from "heroui-native";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { openInvoiceGroup, openNewInvoice, openReadyToInvoice } from "@/components/open-invoice";
import { Chevron, InitialsAvatar, PatientRow } from "@/components/patient-row";
import { Screen } from "@/components/screen";
import { SearchClearButton } from "@/components/search-clear-button";
import { EmptyState } from "@/components/states";
import { HomeSkeleton } from "@/components/skeletons";
import { Text } from "@/components/text";
import { PracticeGate, usePracticeData } from "@/data/practice-data";
import { useThemeColors, useThemeStatusTags } from "@/theme/theme-colors";
import { localDate } from "@/utils/local-date";

function addPatient(name?: string): void {
  router.navigate(name ? { pathname: "/patient/new", params: { name } } : "/patient/new");
}

/** Shown when nobody has been added yet: what to do first, and what an invoice will need. */
function NoPatients({
  words,
  missing,
}: {
  words: PersonWords;
  missing: { label: string; href: "/profile" | "/price-list" }[];
}) {
  const colors = useThemeColors();
  return (
    <View
      accessibilityLabel={`No ${words.plural} yet`}
      className="flex-1 items-center justify-center gap-2 py-10"
    >
      <Svg width={32} height={32} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
        <Circle cx={12} cy={8} r={4} stroke={colors.mutedText} strokeWidth={2} />
        <Path
          d="M4 21c1-4 4-6 8-6s7 2 8 6"
          stroke={colors.mutedText}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
      <Text className="font-medium text-foreground">No {words.plural} yet</Text>
      <Text className="text-center text-sm text-muted">
        Add your first {words.singular} to start a note.
      </Text>
      {missing.length > 0 ? (
        <View className="flex-row flex-wrap items-center justify-center">
          <Text className="text-sm text-muted">Before you send an invoice: </Text>
          {missing.map((item, index) => (
            <View key={item.href} className="flex-row items-center">
              {index > 0 ? <Text className="text-sm text-muted"> · </Text> : null}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={item.label}
                onPress={() => router.navigate(item.href)}
                className="min-h-11 justify-center active:opacity-70"
              >
                <Text className="text-sm text-link underline">{item.label}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The tray icon on Ready to invoice. */
function TrayIcon() {
  const colors = useThemeColors();
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Path
        d="M4 13l2.5-7h11L20 13v6H4v-6zM4 13h5l1 2h4l1-2h5"
        stroke={colors.primaryStrong}
        strokeWidth={2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The clock icon on Waiting, in the waiting-on-payment tag's colour. */
function ClockIcon() {
  const tags = useThemeStatusTags();
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
      <Circle cx={12} cy={12} r={8.5} stroke={tags.sent.text} strokeWidth={2} />
      <Path d="M12 7.5V12l3 2" stroke={tags.sent.text} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Home: "Who are you seeing?" with search, then two to-do cards side by side (visits
 * ready to invoice, money waiting on payment) and Recent as list rows.
 */
function HomeScreen({ today = new Date() }: { today?: Date }) {
  const { patients, visits, invoices, lineItems, profile, priceItems, settings } =
    usePracticeData();
  const words = personWords(resolvedPersonTerm(settings));
  const [query, setQuery] = useState("");
  const todayDate = localDate(today);
  const recent = useMemo(
    () => recentRows(patients, visits, todayDate),
    [patients, visits, todayDate],
  );
  const groups = useMemo(() => homeGroups(visits, invoices), [visits, invoices]);
  const matches = useMemo(() => searchPatients(patients, query), [patients, query]);
  const searching = query.trim() !== "";
  const readyVisits = groups.readyToInvoice.reduce((sum, group) => sum + group.visitIds.length, 0);
  const waitingCents = useMemo(
    () =>
      groups.waitingOnPayment.reduce(
        (sum, invoice) =>
          sum +
          invoiceTotals(
            lineItems.filter((line) => line.invoiceId === invoice.id),
            invoice,
          ).totalCents,
        0,
      ),
    [groups, lineItems],
  );
  const caughtUp = readyVisits === 0 && groups.waitingOnPayment.length === 0;

  /** One person waiting goes straight to their New invoice; several, to the list. */
  function openReady() {
    const ready = readyPatients(patients, visits);
    const only = ready.length === 1 ? ready[0] : undefined;
    if (only) openNewInvoice(only.patient.id);
    else openReadyToInvoice();
  }

  if (patients.length === 0) {
    const missing: { label: string; href: "/profile" | "/price-list" }[] = [];
    if (profileErrors(profile).length > 0) {
      missing.push({ label: "Fill in your profile", href: "/profile" });
    }
    if (priceItems.length === 0) {
      missing.push({ label: "Add a price list item", href: "/price-list" });
    }
    return (
      <Screen
        title="Who are you seeing?"
        footer={
          <Button className="min-h-12 w-full" onPress={() => addPatient()}>
            {`Add ${words.singular}`}
          </Button>
        }
      >
        <NoPatients words={words} missing={missing} />
      </Screen>
    );
  }

  return (
    <Screen title="Who are you seeing?">
      <SearchField value={query} onChange={setQuery}>
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input
            placeholder={`Search ${words.plural}`}
            accessibilityLabel={`Search ${words.plural}`}
          />
          <SearchClearButton />
        </SearchField.Group>
      </SearchField>

      {searching ? (
        matches.length > 0 ? (
          <View
            accessibilityLabel={`Matching ${words.plural}`}
            className="overflow-hidden rounded-lg border border-border bg-surface"
          >
            {matches.map((patient, index) => (
              <PatientRow
                key={patient.id}
                patient={patient}
                first={index === 0}
                trailing={<Chevron />}
              />
            ))}
          </View>
        ) : (
          <EmptyState
            icon="search"
            title={`No ${words.plural} match “${query.trim()}”`}
            body={`Check the spelling, or add them as a new ${words.singular}.`}
          >
            {/* Starts the new person with the name already typed. */}
            <Button
              className="h-auto min-h-11 max-w-full py-2"
              variant="secondary"
              accessibilityLabel={`New ${words.singular} named “${query.trim()}”`}
              onPress={() => addPatient(query.trim())}
            >
              <Button.Label className="shrink">{`New ${words.singular}`}</Button.Label>
            </Button>
            <Button variant="ghost" className="min-h-11" onPress={() => setQuery("")}>
              Clear search
            </Button>
          </EmptyState>
        )
      ) : (
        <>
          {caughtUp ? (
            <EmptyState
              card
              done
              icon="check"
              title="You're all caught up"
              body="Nothing to invoice and nothing waiting on payment. Notes you write today will show up here."
            />
          ) : (
            <View accessibilityLabel="To do" className="flex-row gap-3">
              <TodoCard
                icon={<TrayIcon />}
                label="Ready to invoice"
                value={countLabel(readyVisits, "visit")}
                detail={countLabel(groups.readyToInvoice.length, words.singular, words.plural)}
                onPress={readyVisits > 0 ? openReady : undefined}
              />
              <TodoCard
                icon={<ClockIcon />}
                label="Waiting"
                value={formatCad(waitingCents)}
                detail={countLabel(groups.waitingOnPayment.length, "invoice")}
                onPress={() => openInvoiceGroup("waiting")}
              />
            </View>
          )}

          {recent.length > 0 ? (
            <View className="gap-3">
              <Text accessibilityRole="header" className="text-sm text-muted">
                Recent
              </Text>
              <View
                accessibilityLabel={`Recent ${words.plural}`}
                className="overflow-hidden rounded-lg border border-border bg-surface"
              >
                {recent.map((row, index) => {
                  const last = lastVisit(visits, row.patient.id);
                  const seenToday = last?.visitDate === todayDate;
                  const when = last
                    ? seenToday
                      ? "Today"
                      : formatDayMonth(last.visitDate, todayDate)
                    : "No visits yet";
                  const detail = [when, row.patient.reasonForVisit]
                    .filter((part): part is string => part !== null && part !== "")
                    .join(" · ");
                  return (
                    <PatientRow
                      key={row.patient.id}
                      patient={row.patient}
                      detail={detail}
                      first={index === 0}
                      label={`${row.patient.fullName}, ${row.lastVisit}`}
                      leading={<InitialsAvatar fullName={row.patient.fullName} />}
                      trailing={
                        seenToday ? (
                          <View className="flex-row items-center gap-2">
                            <View testID="seen-today" className="size-1.5 rounded-full bg-accent" />
                            <Chevron />
                          </View>
                        ) : (
                          <Chevron />
                        )
                      }
                    />
                  );
                })}
              </View>
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/**
 * A count on Home: an icon and label, the figure, and a quiet line under it. With
 * `onPress` it opens what it counts; without, it only reports (nothing to invoice).
 */
function TodoCard({
  icon,
  label,
  value,
  detail,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  onPress?: (() => void) | undefined;
}) {
  const content = (
    <>
      <View className="flex-row items-center gap-1.5">
        {icon}
        <Text className="shrink text-[13px] text-muted">{label}</Text>
      </View>
      <Text className="font-medium text-[22px] text-foreground tabular-nums">{value}</Text>
      <Text className="text-[13px] text-muted tabular-nums">{detail}</Text>
    </>
  );
  const cardClass = "flex-1 gap-1 rounded-lg border border-border bg-surface p-4";
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${label}, ${value}, ${detail}`} className={cardClass}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}, ${detail}`}
      onPress={onPress}
      className={`${cardClass} active:opacity-70`}
    >
      {content}
    </Pressable>
  );
}

/** Home, behind a skeleton in its shape until the practice has been read. */
export function Home({ today }: { today?: Date }) {
  return (
    <PracticeGate skeleton={(showBlocks) => <HomeSkeleton showBlocks={showBlocks} />}>
      <HomeScreen {...(today ? { today } : {})} />
    </PracticeGate>
  );
}
