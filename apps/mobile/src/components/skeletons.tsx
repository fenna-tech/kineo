import { Skeleton } from "heroui-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Screen } from "./screen";

/**
 * What each screen shows while the practice is first read from the local database
 * (design brief, States): the screen's own frame (tab bar, back arrow, heading where
 * it's known) with grey blocks in the shape of what's coming. `showBlocks` is false
 * for the first 300 ms, so a quick read never flashes a skeleton.
 */
interface SkeletonProps {
  showBlocks: boolean;
}

/** One block. Still, not pulsing, when the system asks for reduced motion. */
function Block({ className }: { className: string }) {
  const reduceMotion = useReducedMotion();
  return <Skeleton variant={reduceMotion ? "none" : "shimmer"} className={className} />;
}

/** The busy container: one label for screen readers, the blocks hidden from them. */
function Busy({
  label,
  showBlocks,
  children,
}: {
  label: string;
  showBlocks: boolean;
  children: ReactNode;
}) {
  return (
    <View accessibilityLabel={label} accessibilityState={{ busy: true }}>
      {showBlocks ? (
        <View
          testID="skeleton-blocks"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="gap-6"
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

/** Home: the real heading, then the search field, the recent list and two to-do cards. */
export function HomeSkeleton({ showBlocks }: SkeletonProps) {
  return (
    <Screen title="Who are you seeing?">
      <Busy label="Loading Home" showBlocks={showBlocks}>
        <Block className="h-11 w-full rounded-md" />
        <View className="gap-2">
          <Block className="h-3.5 w-16 rounded" />
          <SkeletonList rows={3} />
        </View>
        <View className="flex-row gap-3">
          <Block className="h-20 flex-1 rounded-lg" />
          <Block className="h-20 flex-1 rounded-lg" />
        </View>
      </Busy>
    </Screen>
  );
}

/** Patient: a bar for the name (not known yet), its chips, the tabs, then the visits list. */
export function PatientSkeleton({ showBlocks }: SkeletonProps) {
  return (
    <Screen back title={showBlocks ? <Block className="h-8 w-56 rounded-md" /> : null}>
      <Busy label="Loading patient" showBlocks={showBlocks}>
        <View className="flex-row gap-2">
          <Block className="h-6 w-28 rounded-full" />
          <Block className="h-6 w-20 rounded-full" />
        </View>
        <Block className="h-11 w-full rounded-md" />
        <SkeletonList rows={4} icon="small" />
      </Busy>
    </Screen>
  );
}

/**
 * One row of a list card while loading (Figma "M / Loading · patients"): a square where
 * the initials or icon go, then a longer and a shorter line. Widths vary row to row so
 * the list reads as content, not a grid.
 */
const LINE_WIDTHS = [
  ["w-40", "w-24"],
  ["w-32", "w-28"],
  ["w-44", "w-20"],
  ["w-36", "w-24"],
] as const;

function SkeletonRow({ index, icon = "tile" }: { index: number; icon?: "tile" | "small" }) {
  const [long, short] = LINE_WIDTHS[index % LINE_WIDTHS.length] ?? LINE_WIDTHS[0];
  return (
    <View
      className={`flex-row items-center gap-3 px-4 py-3 ${index > 0 ? "border-t border-border" : ""}`}
    >
      <Block className={icon === "tile" ? "size-9 rounded-md" : "size-[18px] rounded"} />
      <View className="flex-1 gap-2">
        <Block className={`h-3.5 rounded ${long}`} />
        <Block className={`h-3 rounded ${short}`} />
      </View>
    </View>
  );
}

/** A list card of `rows` loading rows. */
function SkeletonList({ rows, icon }: { rows: number; icon?: "tile" | "small" }) {
  return (
    <View className="overflow-hidden rounded-[10px] border border-border bg-surface">
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonRow key={index} index={index} {...(icon ? { icon } : {})} />
      ))}
    </View>
  );
}

/** Invoices, and the Patients list (with its search field): a list card of rows. */
export function ListSkeleton({
  title,
  label,
  showBlocks,
  search = false,
}: SkeletonProps & { title: string; label: string; search?: boolean }) {
  return (
    <Screen title={title}>
      <Busy label={label} showBlocks={showBlocks}>
        <View className="gap-3">
          {search ? <Block className="h-11 w-full rounded-md" /> : null}
          <SkeletonList rows={7} />
        </View>
      </Busy>
    </Screen>
  );
}

/** Settings: its heading, then its two groups of rows. */
export function SettingsSkeleton({ showBlocks }: SkeletonProps) {
  return (
    <Screen title="Settings">
      <Busy label="Loading settings" showBlocks={showBlocks}>
        <View className="-mt-3 gap-3">
          <SkeletonList rows={5} icon="small" />
          <SkeletonList rows={2} icon="small" />
        </View>
      </Busy>
    </Screen>
  );
}

/**
 * Any other detail screen that needs the practice: its heading, then a list card of
 * field-shaped rows. `backText` matches the screen's own "← Settings" header.
 */
export function FormSkeleton({
  title,
  backText,
  showBlocks,
}: SkeletonProps & { title: string; backText?: string }) {
  return (
    <Screen {...(backText ? { backText } : { back: true })} title={title}>
      <Busy label={`Loading ${title.toLowerCase()}`} showBlocks={showBlocks}>
        <View className={backText ? "gap-3" : "gap-6"}>
          <View className="overflow-hidden rounded-[10px] border border-border bg-surface">
            {[0, 1, 2, 3].map((row) => (
              <View
                key={row}
                className={`gap-2 px-4 py-3 ${row > 0 ? "border-t border-border" : ""}`}
              >
                <Block className="h-3 w-24 rounded" />
                <Block className={`h-3.5 rounded ${LINE_WIDTHS[row]?.[0] ?? "w-40"}`} />
              </View>
            ))}
          </View>
        </View>
      </Busy>
    </Screen>
  );
}
