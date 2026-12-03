import { APPEARANCE_LABELS, APPEARANCE_SETTINGS } from "@kineo/shared";
import { ChoiceRow, ListCard } from "@/components/list-card";
import { Screen } from "@/components/screen";
import { useAppearanceSetting } from "@/theme/appearance";

/**
 * Settings › Appearance (Figma "M / Appearance"): Match system, Light or Dark, kept on
 * this phone. Applies at once.
 */
export function Appearance() {
  const [setting, setSetting] = useAppearanceSetting();
  return (
    <Screen backText="Settings" title="Appearance" subtitle="Saved on this phone only.">
      <ListCard label="Appearance" role="radiogroup">
        {APPEARANCE_SETTINGS.map((option, index) => (
          <ChoiceRow
            key={option}
            first={index === 0}
            label={APPEARANCE_LABELS[option]}
            {...(option === "system" ? { caption: "Follows your phone's setting" } : {})}
            selected={option === setting}
            onPress={() => setSetting(option)}
          />
        ))}
      </ListCard>
    </Screen>
  );
}
