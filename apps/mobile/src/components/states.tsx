import type { ReactNode } from "react";
import { View } from "react-native";
import { useThemeColors, useThemeStatusTags } from "@/theme/theme-colors";
import { Icon, type IconName } from "./icons";
import { Text } from "./text";

/**
 * An empty state (Figma "M / Empty · …"): a round mark, what's empty, the next step,
 * and the actions under it. `done` marks good news ("You're all caught up") with the
 * accent tick on its tint; anything else sits on grey. `card` puts it in a bordered
 * card, as on Home and in lists; without it, it sits on the page (no search match).
 */
export function EmptyState({
  icon,
  done = false,
  title,
  body,
  card = false,
  children,
}: {
  icon: IconName;
  done?: boolean;
  title: string;
  body: string;
  card?: boolean;
  children?: ReactNode;
}) {
  const colors = useThemeColors();
  return (
    <View
      className={`items-center gap-2 px-6 ${card ? "rounded-[10px] border border-border bg-surface py-10" : "py-8"}`}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="mb-2 size-12 items-center justify-center rounded-full"
        style={{ backgroundColor: done ? colors.tint : colors.muted }}
      >
        <Icon name={icon} size={20} color={done ? colors.textOnTint : colors.mutedText} />
      </View>
      <Text
        accessibilityRole="header"
        className="text-center font-semibold text-base text-foreground"
      >
        {title}
      </Text>
      <Text className="max-w-[280px] text-center text-sm text-muted">{body}</Text>
      {children ? <View className="mt-2 items-center gap-1">{children}</View> : null}
    </View>
  );
}

/**
 * A notice at the top of a screen (Figma "Alert"): `waiting` in amber for something that
 * will sort itself out ("You're offline"), `error` in red for something to fix ("Can't
 * send yet"). The icon and the words carry the meaning; colour only backs them up.
 */
export function Notice({
  tone,
  icon,
  title,
  body,
  action,
}: {
  tone: "waiting" | "error";
  icon: IconName;
  title: string;
  body?: string;
  /** A short text button at the end, such as "Fix". */
  action?: ReactNode;
}) {
  const tags = useThemeStatusTags();
  const { text, background } = tone === "waiting" ? tags.sent : tags.error;
  const colors = useThemeColors();
  return (
    <View
      accessible
      accessibilityRole="alert"
      className="flex-row items-start gap-3 rounded-lg px-4 py-3"
      style={{ backgroundColor: background }}
    >
      <View className="pt-0.5">
        <Icon name={icon} size={18} color={text} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-medium" style={{ color: text }}>
          {title}
        </Text>
        {body ? (
          <Text className="text-sm" style={{ color: colors.text }}>
            {body}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}
