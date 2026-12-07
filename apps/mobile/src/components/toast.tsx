import {
  Toast,
  useToast as useHeroToast,
  type ToastComponentProps,
  type ToastShowOptions,
} from "heroui-native";
import { useEffect, useMemo, useRef } from "react";
import { Pressable } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useThemeColors } from "@/theme/theme-colors";
import { Text } from "./text";

/**
 * A confirmation ("Note saved") or a problem ("Couldn't save. Try again"). Problems get
 * the alert mark instead of the tick, so they never rely on colour alone.
 */
export type ToastTone = "default" | "danger";

/** What `toast.show` takes: the label alone, or the label with options. */
export interface AppToastConfig {
  label: string;
  /** `danger` for a problem; anything else is a confirmation. */
  variant?: ToastTone | "success" | "accent" | "warning";
  /** A short action at the end, such as "Undo" or "Retry". */
  actionLabel?: string;
  /** `hide` closes this toast. */
  onActionPress?: (helpers: { hide: () => void }) => void;
  /** Milliseconds on screen, or `persistent` to stay until dismissed (toasts with Undo). */
  duration?: number | "persistent";
  id?: string;
  onHide?: () => void;
  /**
   * For Undo: true once the record changed since the toast was shown (another action,
   * or another device). The action then only closes the toast, so it never acts on a
   * record it no longer describes.
   */
  isStale?: () => boolean;
  /**
   * A toast with an action belongs to the screen it was shown on and goes when you
   * leave it. Set this when the screen closes as the toast is shown (it belongs to the
   * screen you land on instead).
   */
  shownWhileLeaving?: boolean;
}

export interface AppToastManager {
  show: (config: string | AppToastConfig) => string;
  hide: (ids?: string | string[]) => void;
}

function Mark({ tone, color }: { tone: ToastTone; color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none" accessibilityElementsHidden>
      {tone === "danger" ? (
        <>
          <Circle cx={8} cy={8} r={6.25} stroke={color} strokeWidth={1.5} />
          <Path
            d="M8 4.75v3.75M8 10.75v.5"
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </>
      ) : (
        <Path
          d="M3.5 8.5l3 3 6-7"
          stroke={color}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </Svg>
  );
}

/**
 * The toast itself (Sync & states board): dark, 8px corners, a tick or an alert mark,
 * the label, an optional action in medium weight and a close button. In dark mode the
 * colours swap, so it still stands apart from the page.
 */
function AppToast({ config, ...props }: ToastComponentProps & { config: AppToastConfig }) {
  const colors = useThemeColors();
  const tone: ToastTone = config.variant === "danger" ? "danger" : "default";
  const ink = colors.pageBackground;
  return (
    <Toast
      {...props}
      variant="default"
      placement="bottom"
      className="flex-row items-center gap-3 rounded-lg py-2 pr-1 pl-4"
      style={{ backgroundColor: colors.text }}
    >
      <Mark tone={tone} color={ink} />
      <Text
        accessibilityRole={tone === "danger" ? "alert" : "text"}
        className="flex-1 text-sm"
        style={{ color: ink }}
      >
        {config.label}
      </Text>
      {config.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={config.actionLabel}
          onPress={() => {
            if (config.isStale?.()) props.hide(props.id);
            else config.onActionPress?.({ hide: () => props.hide(props.id) });
          }}
          className="min-h-11 justify-center px-2 active:opacity-70"
        >
          <Text className="text-sm font-medium" style={{ color: ink }}>
            {config.actionLabel}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss"
        onPress={() => props.hide(props.id)}
        className="size-11 items-center justify-center active:opacity-70"
      >
        <Svg width={14} height={14} viewBox="0 0 16 16" fill="none" accessibilityElementsHidden>
          <Path d="M4 4l8 8M12 4l-8 8" stroke={ink} strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      </Pressable>
    </Toast>
  );
}

/**
 * The toast with an action showing now, and the screen (path) it belongs to: null until
 * the screen it lands on is known (`shownWhileLeaving`). Only one toast shows at a time.
 */
let actionToast: { id: string; path: string | null; hide: () => void } | null = null;
let currentPath: string | null = null;

/** Tells the toasts which screen is in front; one with an action goes once you leave its screen. */
export function toastScreenChanged(path: string): void {
  currentPath = path;
  if (!actionToast) return;
  if (actionToast.path === null) actionToast.path = path;
  else if (actionToast.path !== path) {
    actionToast.hide();
    actionToast = null;
  }
}

/** Keeps the toasts told of the screen in front (the root layout calls it with the path). */
export function useToastScreen(path: string): void {
  useEffect(() => toastScreenChanged(path), [path]);
}

/**
 * The app's toasts: the same `toast.show` as HeroUI Native's, drawn as the redesign's
 * dark toast. Confirmations go after 4 seconds; ones with Undo pass `persistent` and
 * stay until used, dismissed, replaced by the next toast or their screen is left.
 */
export function useToast(): { toast: AppToastManager } {
  const { toast } = useHeroToast();
  // HeroUI's manager changes whenever a toast comes or goes; ours stays the same, so
  // screens can keep it in effect dependencies without re-running them.
  const latest = useRef(toast);
  latest.current = toast;
  return useMemo(() => {
    const show = (input: string | AppToastConfig): string => {
      const config: AppToastConfig = typeof input === "string" ? { label: input } : input;
      // One at a time: a new toast replaces the one showing, so Undo toasts never pile up.
      latest.current.hide("all");
      actionToast = null;
      const options: ToastShowOptions = {
        component: (props) => <AppToast {...props} config={config} />,
        ...(config.duration !== undefined ? { duration: config.duration } : {}),
        ...(config.id !== undefined ? { id: config.id } : {}),
        ...(config.onHide ? { onHide: config.onHide } : {}),
      };
      const id = latest.current.show(options);
      if (config.actionLabel) {
        const path = config.shownWhileLeaving ? null : currentPath;
        actionToast = { id, path, hide: () => latest.current.hide(id) };
      }
      return id;
    };
    const hide = (ids?: string | string[]) => latest.current.hide(ids);
    return { toast: { show, hide } };
  }, []);
}
