import { Stack } from "expo-router";
import { Keyboard } from "react-native";

/** The little of a stack screen's navigation that `popToRootWhenTabLeft` needs. */
interface StackScreenNavigation {
  getParent: () => { isFocused: () => boolean } | undefined;
  canGoBack: () => boolean;
  popToTop: () => void;
}

/**
 * Called when a screen in the stack loses focus: if that's because another tab was
 * chosen (the tab itself is no longer focused), the stack goes back to its first screen,
 * so the tab opens there next time.
 */
export function popToRootWhenTabLeft(navigation: StackScreenNavigation): void {
  if (navigation.getParent()?.isFocused() === false && navigation.canGoBack()) {
    navigation.popToTop();
  }
}

/**
 * A tab's stack: its detail screens push on top of the tab's first screen, each
 * with only a back link (no header). The keyboard closes when a screen is left,
 * including by switching tabs, so it never stays up over another screen. With
 * `resetOnLeave`, leaving the tab also takes the stack back to its first screen.
 */
export function TabStack({ resetOnLeave = false }: { resetOnLeave?: boolean }) {
  return (
    <Stack
      screenOptions={{ headerShown: false }}
      screenListeners={({ navigation }: { navigation: StackScreenNavigation }) => ({
        blur: () => {
          Keyboard.dismiss();
          if (resetOnLeave) popToRootWhenTabLeft(navigation);
        },
      })}
    />
  );
}
