import type { ReactNode } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useThemeColors } from "@/theme/theme-colors";

/**
 * The redesign's line icons (Figma "Icon/…"), drawn at 1.5px on a 24px grid. They are
 * decoration: every one sits beside a word, so screen readers skip them.
 */
export type IconName =
  | "building"
  | "user"
  | "invoice"
  | "note"
  | "wallet"
  | "sliders"
  | "image"
  | "chevronRight"
  | "check"
  | "cloudOff"
  | "sync"
  | "search"
  | "alert"
  | "error"
  | "clock"
  | "lock"
  | "users"
  | "trash";

const PATHS: Record<IconName, ReactNode> = {
  trash: (
    <Path d="M4 7h16M9 7V4.5h6V7M6.5 7l.9 12.6a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v6M14 11v6" />
  ),
  building: (
    <>
      <Rect x={5} y={3} width={14} height={18} rx={1.5} />
      <Path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" />
    </>
  ),
  user: (
    <>
      <Circle cx={12} cy={8} r={3.5} />
      <Path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  invoice: (
    <>
      <Path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z" />
      <Path d="M14 3v4h4M9 12h6M9 16h6" />
    </>
  ),
  note: (
    <>
      <Rect x={5} y={3} width={14} height={18} rx={1.5} />
      <Path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  wallet: (
    <>
      <Rect x={3} y={6} width={18} height={14} rx={2} />
      <Path d="M3 10h18M6 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
    </>
  ),
  sliders: (
    <>
      <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <Circle cx={15} cy={7} r={2} />
      <Circle cx={9} cy={17} r={2} />
    </>
  ),
  image: (
    <>
      <Rect x={3} y={5} width={18} height={14} rx={2} />
      <Circle cx={9} cy={10} r={1.5} />
      <Path d="M21 16l-5-5-8 8" />
    </>
  ),
  chevronRight: <Path d="M9 6l6 6-6 6" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  cloudOff: (
    <>
      <Path d="M8.5 8.6A5 5 0 0 0 6.5 18H17M20.6 16.4A4 4 0 0 0 17 10h-.3A6 6 0 0 0 10.3 5.4" />
      <Path d="M3 3l18 18" />
    </>
  ),
  sync: (
    <>
      <Path d="M4 11a8 8 0 0 1 14.3-4.3L20 8.5M20 4v4.5h-4.5" />
      <Path d="M20 13a8 8 0 0 1-14.3 4.3L4 15.5M4 20v-4.5h4.5" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={6.5} />
      <Path d="M20 20l-4.2-4.2" />
    </>
  ),
  alert: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7.5v5.5M12 16.5v.5" />
    </>
  ),
  error: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  lock: (
    <>
      <Rect x={5} y={11} width={14} height={10} rx={2} />
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  users: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      <Path d="M2.5 20c.7-3.4 3.3-5.5 6.5-5.5s5.8 2.1 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.7 2.6 3 5.2" />
    </>
  ),
};

/** One icon, `size` px square, in `color` (the text colour unless given). */
export function Icon({
  name,
  size = 18,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const colors = useThemeColors();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? colors.text}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {PATHS[name]}
    </Svg>
  );
}
