import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router";
import { AccountContext, type Account } from "../auth/account";
import { ToastHost } from "../components/Toasts";
import type { PracticeStore } from "../data/practiceStore";
import { PracticeStoreProvider } from "../data/PracticeStoreProvider";
import { createAppRouter } from "../router";
import { TestStore } from "./testStore";

/**
 * Renders the whole app starting at `path`, with a fresh test store over the demo
 * practice (or the one given) and a user-event instance for clicks and typing. Pass
 * `account` to render as a signed-in practitioner (Settings then shows Sign out).
 * Pass `practice` to give the screens a different store than the one returned.
 */
export function renderApp(
  path = "/",
  store = new TestStore(),
  account: Account | null = null,
  practice: PracticeStore = store,
) {
  const router = createAppRouter([path]);
  const user = userEvent.setup();
  return {
    user,
    router,
    store,
    ...render(
      <AccountContext.Provider value={account}>
        <PracticeStoreProvider store={practice}>
          <RouterProvider router={router} />
          <ToastHost />
        </PracticeStoreProvider>
      </AccountContext.Provider>,
    ),
  };
}
