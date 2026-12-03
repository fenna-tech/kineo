import { Navigate } from "react-router";
import { AccountSection } from "../components/AccountSection";
import { AppearanceSection } from "../components/AppearanceSection";
import { LegalFooter } from "../components/LegalFooter";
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
