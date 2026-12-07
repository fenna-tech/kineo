import { Button } from "heroui-native";
import type { ReactNode } from "react";
import { View } from "react-native";

/**
 * A button for an action that takes a moment ("Save note" → "Saving…"). While
 * `pending` it keeps at least its width and its colour, shows `pendingLabel`, and
 * ignores taps. The label is announced as a status; the button reports itself busy.
 */
export function PendingButton({
  pending,
  pendingLabel,
  label,
  onPress,
  isDisabled = false,
  variant = "primary",
  className = "min-h-11 self-start",
  icon,
}: {
  pending: boolean;
  pendingLabel: string;
  /** The button's usual label. */
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  /** `danger` is the red button that confirms something destructive, in a sheet. */
  variant?: "primary" | "danger" | "secondary" | "outline" | "ghost";
  className?: string;
  /** Shown before the usual label, such as Google's "G" on Continue with Google. */
  icon?: ReactNode;
}) {
  return (
    <Button
      className={className}
      variant={variant}
      // Not `isDisabled` while pending: that would grey the button out.
      isDisabled={isDisabled && !pending}
      onPress={pending ? undefined : onPress}
      accessibilityState={{ busy: pending, disabled: pending || isDisabled }}
    >
      {/* While pending the usual label stays, invisible and flat, so the button keeps at
          least its width; the pending label sits in the flow, so it's never clipped. */}
      <View className="items-center justify-center">
        <View
          className={`flex-row items-center gap-2.5 ${pending ? "h-0 overflow-hidden opacity-0" : ""}`}
          importantForAccessibility={pending ? "no-hide-descendants" : "auto"}
          accessibilityElementsHidden={pending}
        >
          {icon}
          <Button.Label>{label}</Button.Label>
        </View>
        {pending ? (
          // A steady label, no spinner: a moving glyph beside it read as a broken label.
          <View accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Button.Label numberOfLines={1}>{pendingLabel}</Button.Label>
          </View>
        ) : null}
      </View>
    </Button>
  );
}
