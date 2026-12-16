import { needsOnboarding } from "@kineo/shared";
import { useSyncExternalStore } from "react";
import { RouterProvider } from "react-router";
import { SignUpProfileName } from "./auth/SignUpProfileName";
import { ToastHost } from "./components/Toasts";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { useStore } from "./data/PracticeStoreProvider";
import { appRouter } from "./router";
import { Onboarding } from "./screens/Onboarding";

/**
 * The screens. The store comes from LocalSessionProvider (main.tsx). A new account
 * (not set up, with no patients, invoices or price list yet) sees onboarding first; until the data has been read
 * the router shows its skeletons as usual.
 */
export default function App() {
  const store = useStore();
  const data = useSyncExternalStore(store.subscribe, store.getState);
  // Anything already in the practice means it was set up before onboarding existed
  // (its onboarded_at may simply not have synced to this computer yet), so it skips.
  const onboarding =
    data !== null &&
    data.invoices.length === 0 &&
    data.priceItems.length === 0 &&
    needsOnboarding({ onboardedAt: data.settings.onboardedAt, patientCount: data.patients.length });
  return (
    <>
      {onboarding ? <Onboarding /> : <RouterProvider router={appRouter} />}
      <SignUpProfileName />
      <ToastHost />
      <UpdatePrompt />
    </>
  );
}
