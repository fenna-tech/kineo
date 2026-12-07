import { Navigate } from "react-router";
import { AccountSection } from "../components/AccountSection";
import { AppearanceSection } from "../components/AppearanceSection";
import { LegalFooter } from "../components/LegalFooter";
import { NoteSuggestionsSection } from "../components/NoteSuggestionsSection";
import { SettingsScreen } from "../components/SettingsScreen";

/** Settings opens on its first page, Practice profile. */
export function Settings() {
  return <Navigate to="/settings/practice" replace />;
}

/** Settings › Appearance and account: light or dark for this computer, and Sign out. */
export function AccountSettings() {
  return (
    <SettingsScreen
      title="Appearance and account"
      subtitle="Appearance is saved on this computer only."
    >
      <AppearanceSection />
      <AccountSection />
      <LegalFooter />
    </SettingsScreen>
  );
}

/** Settings › Note suggestions: the on-device model and the on/off switch for this computer. */
export function NoteSuggestionsSettings() {
  return (
    <SettingsScreen
      title="Note suggestions"
      subtitle="Suggest the rest of a sentence while you write notes."
    >
      <NoteSuggestionsSection />
    </SettingsScreen>
  );
}
