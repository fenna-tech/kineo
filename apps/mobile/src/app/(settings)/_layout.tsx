import { TabStack } from "@/components/tab-stack";

/**
 * The Settings tab's stack: each settings page pushes on top of the list. Leaving the
 * tab goes back to the list, so tapping Settings always opens Settings.
 */
export default function SettingsLayout() {
  return <TabStack resetOnLeave />;
}
