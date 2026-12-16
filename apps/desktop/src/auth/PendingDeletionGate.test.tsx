import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountDeletionError } from "@kineo/shared";
import { describe, expect, it, vi } from "vitest";
import { ToastHost } from "../components/Toasts";
import { AccountContext, type Account } from "./account";
import { PendingDeletionGate } from "./PendingDeletionGate";

const DELETE_ON = new Date(2027, 2, 16, 12).toISOString();

function show(
  rpc: Account["callAccountRpc"],
  signOutResults: ("signed-out" | "unsynced-changes")[] = [],
) {
  const signOut = vi.fn<Account["signOut"]>();
  for (const result of signOutResults) signOut.mockResolvedValueOnce(result);
  const account = {
    email: "alex@example.com",
    signOut,
    callAccountRpc: vi.fn<Account["callAccountRpc"]>(rpc),
  } satisfies Account;
  const user = userEvent.setup();
  render(
    <AccountContext.Provider value={account}>
      <PendingDeletionGate>
        <p>The app</p>
      </PendingDeletionGate>
      <ToastHost />
    </AccountContext.Provider>,
  );
  return { account, user };
}

describe("PendingDeletionGate", () => {
  it("shows the app when no deletion is waiting", async () => {
    const { account } = show(async () => null);
    expect(screen.queryByText("The app")).toBeNull();
    expect(await screen.findByText("The app")).toBeTruthy();
    expect(account.callAccountRpc).toHaveBeenCalledWith("account_deletion_date");
  });

  it("shows the app when the server can't be reached", async () => {
    const { account } = show(async () => {
      throw new AccountDeletionError("offline", true);
    });
    expect(await screen.findByText("The app")).toBeTruthy();
    expect(account.callAccountRpc).toHaveBeenCalled();
  });

  it("shows the date instead of the app, and keeps the account", async () => {
    const { account, user } = show(async (name) =>
      name === "account_deletion_date" ? DELETE_ON : true,
    );
    expect(
      await screen.findByRole("heading", { name: "Your account is set to be deleted" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Your practice will be deleted from our server on 16 Mar 2027. Keep your account to carry on using Kineō on this computer.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("The app")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Keep my account" }));
    expect(await screen.findByText("The app")).toBeTruthy();
    expect(account.callAccountRpc).toHaveBeenLastCalledWith("cancel_account_deletion");
  });

  it("signs out, asking first when changes haven't been saved", async () => {
    const { account, user } = show(async () => DELETE_ON, ["unsynced-changes", "signed-out"]);
    await screen.findByRole("heading", { name: "Your account is set to be deleted" });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Sign out anyway" }));
    await waitFor(() =>
      expect(account.signOut).toHaveBeenLastCalledWith({ discardUnsynced: true }),
    );
  });

  it("checks again when the window comes back into focus", async () => {
    let date: string | null = null;
    show(async () => date);
    await screen.findByText("The app");
    date = DELETE_ON;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(
      await screen.findByRole("heading", { name: "Your account is set to be deleted" }),
    ).toBeTruthy();
  });

  it("ignores a check that started before Keep my account", async () => {
    let stale: ((date: string | null) => void) | undefined;
    let checks = 0;
    const { user } = show(async (name) => {
      if (name === "cancel_account_deletion") return true;
      checks += 1;
      if (checks === 1) return DELETE_ON;
      return new Promise<string | null>((resolve) => {
        stale = resolve;
      });
    });
    await screen.findByRole("heading", { name: "Your account is set to be deleted" });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await user.click(screen.getByRole("button", { name: "Keep my account" }));
    expect(await screen.findByText("The app")).toBeTruthy();
    await act(async () => {
      stale?.(DELETE_ON);
    });
    expect(screen.getByText("The app")).toBeTruthy();
  });
});
