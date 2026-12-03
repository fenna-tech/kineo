import { needsOnboarding } from "@kineo/shared";
import type { ReactNode } from "react";
import { usePracticeDataIfReady } from "@/data/practice-data";
import { Onboarding } from "./index";

/**
 * Shows onboarding instead of the tabs for a new account: not set up, with no
 * patients, invoices or price items. Anything already in the practice means it was
 * set up before (its onboarded_at may just not have synced here yet), so it skips.
 * Until the data has been read the tabs show their own skeletons as usual.
 */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const data = usePracticeDataIfReady();
  const onboarding =
    data !== null &&
    data.invoices.length === 0 &&
    data.priceItems.length === 0 &&
    needsOnboarding({ onboardedAt: data.settings.onboardedAt, patientCount: data.patients.length });
  return onboarding ? <Onboarding /> : children;
}
