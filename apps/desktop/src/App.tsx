import { needsOnboarding } from "@kineo/shared";
import { useSyncExternalStore } from "react";
import { RouterProvider } from "react-router";
import { SignUpProfileName } from "./auth/SignUpProfileName";
import { ToastHost } from "./components/Toasts";
import { useStore } from "./data/PracticeStoreProvider";
import { appRouter } from "./router";
import { Onboarding } from "./screens/Onboarding";

/**
 * The screens. The store comes from LocalSessionProvider (main.tsx). A new account
 * (not set up, nobody added yet) sees onboarding first; until the data has been read
 * the router shows its skeletons as usual.
 */
export default function App() {
  const store = useStore();
  const data = useSyncExternalStore(store.subscribe, store.getState);
  const onboarding =
    data !== null &&
    needsOnboarding({ onboardedAt: data.settings.onboardedAt, patientCount: data.patients.length });
  return (
    <>
      {onboarding ? <Onboarding /> : <RouterProvider router={appRouter} />}
      <SignUpProfileName />
      <ToastHost />
    </>
  );
}
