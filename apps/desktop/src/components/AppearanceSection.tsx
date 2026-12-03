import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  APPEARANCE_LABELS,
  APPEARANCE_SETTINGS,
  parseAppearance,
  type AppearanceSetting,
} from "@kineo/shared";
import { useAppearance } from "../theme/appearance";
import { SETTINGS_CARD } from "./SettingsScreen";

/**
 * Settings › Appearance: Match system, Light or Dark, for this computer only. It
 * applies at once and is kept across restarts and sign-outs.
 */
export function AppearanceSection() {
  const { setting, set } = useAppearance();
  return (
    <section
      aria-labelledby="appearance-title"
      className={`${SETTINGS_CARD} flex-row flex-wrap items-center justify-between`}
    >
      <span className="flex flex-col gap-0.5">
        <span id="appearance-title" className="text-base font-semibold">
          Appearance
        </span>
        <span className="text-sm text-muted">
          Match system follows your computer&apos;s light or dark setting.
        </span>
      </span>
      <ToggleButtonGroup
        aria-labelledby="appearance-title"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={new Set<AppearanceSetting>([setting])}
        onSelectionChange={(keys) => {
          const [key] = keys;
          if (key !== undefined) set(parseAppearance(String(key)));
        }}
      >
        {APPEARANCE_SETTINGS.map((option) => (
          <ToggleButton key={option} id={option} className="min-h-11">
            {APPEARANCE_LABELS[option]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </section>
  );
}
