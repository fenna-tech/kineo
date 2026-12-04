import { Switch } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useThemeColors } from "@/theme/theme-colors";
import { Icon, type IconName } from "./icons";
import { Text } from "./text";

/**
 * A grouped list (Figma "List"): a white card with a 1px border and 10px corners whose
 * rows are split by hairlines. Settings and its pages are built from these.
 */
export function ListCard({
  label,
  role,
  children,
}: {
  /** What a screen reader calls the group. */
  label?: string;
  role?: "radiogroup";
  children: ReactNode;
}) {
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole={role}
      className="overflow-hidden rounded-[10px] border border-border bg-surface"
    >
      {children}
    </View>
  );
}

/** The hairline above every row but the first. */
export function rowBorder(first: boolean): string {
  return first ? "" : "border-t border-border";
}

/**
 * A row that opens a page: an icon, the title, a caption (in the error colour when
 * something needs fixing) and a chevron. Without `onPress` it's information only
 * (a desktop-only setting), so it has no chevron and isn't a button.
 */
export function LinkRow({
  first = false,
  icon,
  title,
  caption,
  problem = false,
  onPress,
}: {
  first?: boolean;
  icon: IconName;
  title: string;
  caption: string;
  problem?: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Icon name={icon} />
      <View className="flex-1">
        <Text className="text-sm text-foreground">{title}</Text>
        <Text className={`text-xs ${problem ? "text-danger" : "text-muted"}`}>{caption}</Text>
      </View>
      {onPress ? <Icon name="chevronRight" size={16} /> : null}
    </>
  );
  const className = `min-h-[60px] flex-row items-center gap-3 px-4 py-3 ${rowBorder(first)}`;
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={`${title}, ${caption}`} className={className}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={caption}
      onPress={onPress}
      className={`${className} active:opacity-70`}
    >
      {body}
    </Pressable>
  );
}

/** A row you pick from a list (Appearance, Practice profile): the label and a tick when chosen. */
export function ChoiceRow({
  first = false,
  label,
  caption,
  selected,
  onPress,
}: {
  first?: boolean;
  label: string;
  caption?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      accessibilityHint={caption}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 px-4 py-3.5 active:opacity-70 ${rowBorder(first)}`}
    >
      <View className="flex-1">
        <Text className="text-sm text-foreground">{label}</Text>
        {caption ? <Text className="text-xs text-muted">{caption}</Text> : null}
      </View>
      {selected ? <Icon name="check" color={colors.textOnTint} /> : <View style={{ width: 18 }} />}
    </Pressable>
  );
}

/**
 * A row with an on/off switch. The whole row is the target; the switch only shows the
 * state (it is hidden from screen readers, which hear the row as the switch).
 */
export function SwitchRow({
  first = false,
  label,
  caption,
  on,
  onChange,
}: {
  first?: boolean;
  label: string;
  caption?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={caption}
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      className={`min-h-12 flex-row items-center gap-3 px-4 py-3 active:opacity-70 ${rowBorder(first)}`}
    >
      <View className="flex-1">
        <Text className="text-sm text-foreground">{label}</Text>
        {caption ? <Text className="text-xs text-muted">{caption}</Text> : null}
      </View>
      <Switch
        isSelected={on}
        onSelectedChange={onChange}
        // HeroUI Native draws the off track from --default, too faint on a card.
        animation={{ backgroundColor: { value: [colors.controlTrack, colors.primaryStrong] } }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </Pressable>
  );
}

/** A small label above a group of rows ("People are called"). */
export function GroupLabel({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="pt-2 text-[13px] font-medium text-muted">
      {children}
    </Text>
  );
}
