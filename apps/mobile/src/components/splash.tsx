import type { ReactNode } from "react";
import { View } from "react-native";
import { useThemeColors } from "@/theme/theme-colors";
import { Icon } from "./icons";
import { Text } from "./text";
import { Wordmark } from "./wordmark";

/**
 * A full-screen wait (Sync & states board, sign-in splash): the app mark and wordmark,
 * an optional short status message (announced once to screen readers), then what's
 * happening beside the sync mark ("Opening your practice…"). Used for the first sync.
 */
export function Splash({ label, children }: { label: string; children?: ReactNode }) {
  const colors = useThemeColors();
  return (
    <View
      accessibilityState={{ busy: true }}
      className="flex-1 items-center justify-center gap-5 bg-background px-10"
    >
      <View className="items-center gap-2">
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="size-11 items-center justify-center rounded-lg border border-border bg-surface"
        >
          <Text className="text-xl font-semibold text-foreground">k</Text>
        </View>
        <Wordmark size={20} />
      </View>
      {children ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          className="items-center gap-1.5"
        >
          {children}
        </View>
      ) : null}
      {/* Indeterminate: no counts, as the first sync's progress isn't known. */}
      <View accessible accessibilityLabel={label} className="flex-row items-center gap-2">
        <Icon name="sync" size={14} color={colors.mutedText} />
        <Text className="text-xs text-muted">{label}</Text>
      </View>
    </View>
  );
}
