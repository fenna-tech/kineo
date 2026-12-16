import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert, AppState, Text, type AlertButton, type AppStateStatus } from "react-native";
import { AccountDeletionError, type CallAccountRpc } from "@kineo/shared";
import { renderScreen } from "@/test/render-screen";
import { AccountContext, type Account } from "./account";
import { PendingDeletionGate } from "./pending-deletion-gate";
import type { SignOutResult } from "./sign-out";

const signOut = jest.fn<(options?: { discardUnsynced?: boolean }) => Promise<SignOutResult>>();
const callAccountRpc = jest.fn<CallAccountRpc>();
const alert = jest.spyOn(Alert, "alert");
const DELETE_ON = new Date(2027, 2, 16, 12).toISOString();

let appStateListener: ((state: AppStateStatus) => void) | null = null;
jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
  appStateListener = listener as (state: AppStateStatus) => void;
  return { remove: () => (appStateListener = null) } as ReturnType<
    typeof AppState.addEventListener
  >;
});

beforeEach(() => {
  jest.clearAllMocks();
});

async function show() {
  const account: Account = { email: "sam@example.com", signOut, callAccountRpc };
  await renderScreen(
    <AccountContext.Provider value={account}>
      <PendingDeletionGate>
        <Text>The app</Text>
      </PendingDeletionGate>
    </AccountContext.Provider>,
  );
}

describe("PendingDeletionGate", () => {
  it("shows the app when no deletion is waiting", async () => {
    callAccountRpc.mockResolvedValue(null);
    await show();
    await waitFor(() => expect(callAccountRpc).toHaveBeenCalledWith("account_deletion_date"));
    expect(screen.getByText("The app")).toBeTruthy();
  });

  it("shows the app when the server can't be reached", async () => {
    callAccountRpc.mockRejectedValue(new AccountDeletionError("offline", true));
    await show();
    await waitFor(() => expect(callAccountRpc).toHaveBeenCalled());
    expect(screen.getByText("The app")).toBeTruthy();
  });

  it("shows the date instead of the app while a deletion is waiting, and keeps the account", async () => {
    callAccountRpc.mockResolvedValue(DELETE_ON);
    await show();
    expect(await screen.findByText("Your account is set to be deleted")).toBeTruthy();
    expect(
      screen.getByText(
        "Your practice will be deleted from our server on 16 Mar 2027. Keep your account to carry on using Kineō on this phone.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("The app")).toBeNull();

    callAccountRpc.mockResolvedValue(true);
    await fireEvent.press(screen.getByText("Keep my account"));
    expect(await screen.findByText("The app")).toBeTruthy();
    expect(callAccountRpc).toHaveBeenLastCalledWith("cancel_account_deletion");
  });

  it("stays on the date and says why when keeping fails", async () => {
    callAccountRpc.mockResolvedValue(DELETE_ON);
    await show();
    await screen.findByText("Your account is set to be deleted");
    callAccountRpc.mockRejectedValue(new AccountDeletionError("Couldn't reach the server."));
    await fireEvent.press(screen.getByText("Keep my account"));
    expect((await screen.findAllByText("Couldn't reach the server.")).length).toBeGreaterThan(0);
    expect(screen.getByText("Your account is set to be deleted")).toBeTruthy();
  });

  it("signs out, asking first when changes haven't been saved", async () => {
    callAccountRpc.mockResolvedValue(DELETE_ON);
    signOut.mockResolvedValue("unsynced-changes");
    await show();
    await screen.findByText("Your account is set to be deleted");
    await fireEvent.press(screen.getByText("Sign out"));
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(signOut).toHaveBeenCalledWith({ discardUnsynced: false });
    const buttons: AlertButton[] = alert.mock.calls[0]?.[2] ?? [];
    signOut.mockResolvedValue("signed-out");
    buttons[1]?.onPress?.();
    await waitFor(() => expect(signOut).toHaveBeenLastCalledWith({ discardUnsynced: true }));
  });

  it("checks again when the app comes back to the front", async () => {
    callAccountRpc.mockResolvedValue(null);
    await show();
    await waitFor(() => expect(callAccountRpc).toHaveBeenCalledTimes(1));
    callAccountRpc.mockResolvedValue(DELETE_ON);
    appStateListener?.("active");
    expect(await screen.findByText("Your account is set to be deleted")).toBeTruthy();
  });
});
