import { screen, waitFor, within } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { AccountDeletionError } from "@kineo/shared";
import type { Account } from "../auth/account";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";

function account(results: Awaited<ReturnType<Account["signOut"]>>[] = ["signed-out"]) {
  const signOut = vi.fn<Account["signOut"]>();
  for (const result of results) signOut.mockResolvedValueOnce(result);
  return {
    email: "alex@example.com",
    signOut,
    callAccountRpc: vi.fn<Account["callAccountRpc"]>(),
  } satisfies Account;
}

describe("Sign out in Settings", () => {
  it("isn't shown without a signed-in account", () => {
    renderApp("/settings/account");
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("shows who's signed in and signs out straight away when everything is saved", async () => {
    const signedIn = account();
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);
    expect(screen.getByText("Signed in as alex@example.com")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signedIn.signOut).toHaveBeenCalledWith({ discardUnsynced: false });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("shows Signing out… while signing out with everything saved", async () => {
    let resolveSignOut: ((result: "signed-out") => void) | undefined;
    const signedIn = {
      email: "jordan@example.com",
      callAccountRpc: vi.fn<Account["callAccountRpc"]>(),
      signOut: vi.fn<Account["signOut"]>(
        () =>
          new Promise<"signed-out">((resolve) => {
            resolveSignOut = resolve;
          }),
      ),
    } satisfies Account;
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);

    const button = screen.getByRole("button", { name: "Sign out" });
    await user.click(button);
    expect(signedIn.signOut).toHaveBeenCalledWith({ discardUnsynced: false });

    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Signing out…");

    await act(async () => {
      resolveSignOut?.("signed-out");
    });
  });

  it("warns about unsaved changes and stays signed in by default", async () => {
    const signedIn = account(["unsynced-changes"]);
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Some changes haven't been saved yet");
    // Staying signed in is the safe choice, so it's the one ready to press.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog).getByRole("button", { name: "Stay signed in" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Stay signed in" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(signedIn.signOut).toHaveBeenCalledTimes(1);
  });

  it("signs out anyway, discarding unsaved changes, when chosen", async () => {
    const signedIn = account(["unsynced-changes", "signed-out"]);
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await user.click(await screen.findByRole("button", { name: "Sign out anyway" }));

    await waitFor(() =>
      expect(signedIn.signOut).toHaveBeenLastCalledWith({ discardUnsynced: true }),
    );
  });

  it("shows Signing out… while signing out anyway from the dialog", async () => {
    let resolveSignOutAnyway: ((result: "signed-out") => void) | undefined;
    const signOut = vi.fn<Account["signOut"]>();
    signOut.mockResolvedValueOnce("unsynced-changes");
    signOut.mockImplementationOnce(
      () =>
        new Promise<"signed-out">((resolve) => {
          resolveSignOutAnyway = resolve;
        }),
    );
    const signedIn = {
      email: "jordan@example.com",
      signOut,
      callAccountRpc: vi.fn<Account["callAccountRpc"]>(),
    } satisfies Account;
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Some changes haven't been saved yet");

    const anywayButton = within(dialog).getByRole("button", { name: "Sign out anyway" });
    await user.click(anywayButton);

    expect(signOut).toHaveBeenLastCalledWith({ discardUnsynced: true });
    expect(await within(dialog).findByRole("status")).toHaveProperty("textContent", "Signing out…");

    await act(async () => {
      resolveSignOutAnyway?.("signed-out");
    });
  });

  it("says what to do if signing out fails", async () => {
    const signedIn = account([]);
    signedIn.signOut.mockRejectedValueOnce(new Error("disk"));
    const { user } = renderApp("/settings/account", new TestStore(), signedIn);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByText("Couldn't sign out. Quit Kineō, open it again and try again."),
    ).toBeTruthy();
  });
});

function practitionerWith(rpc: Account["callAccountRpc"]) {
  const signOut = vi.fn<Account["signOut"]>().mockResolvedValue("signed-out");
  const callAccountRpc = vi.fn<Account["callAccountRpc"]>(rpc);
  return { email: "alex@example.com", signOut, callAccountRpc } satisfies Account;
}

describe("Delete account in Settings", () => {
  it("asks first, with Keep account ready to press, naming the date and the records rule", async () => {
    const practitioner = practitionerWith(async () => null);
    const { user } = renderApp("/settings/account", new TestStore(), practitioner);
    await user.click(screen.getByRole("button", { name: "Delete account" }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Delete your account?");
    expect(dialog.textContent).toMatch(/deleted from our server on \d{1,2} \w{3} \d{4}\./);
    expect(dialog.textContent).toContain("support@fenna.tech");
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(dialog).getByRole("button", { name: "Keep account" }),
      ),
    );
    await user.click(within(dialog).getByRole("button", { name: "Keep account" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(practitioner.callAccountRpc).not.toHaveBeenCalled();
  });

  it("asks the server, then signs out and clears this computer", async () => {
    const practitioner = practitionerWith(async () => "2027-03-16T20:00:00.000Z");
    const { user } = renderApp("/settings/account", new TestStore(), practitioner);
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete account" }));

    await waitFor(() =>
      expect(practitioner.signOut).toHaveBeenCalledWith({ discardUnsynced: true }),
    );
    expect(practitioner.callAccountRpc).toHaveBeenCalledWith("request_account_deletion");
    expect(
      await screen.findByText(/^Your account will be deleted on \d{1,2} Mar 2027\.$/),
    ).toBeTruthy();
  });

  it("stays signed in and says why when the server can't be reached", async () => {
    const practitioner = practitionerWith(async () => {
      throw new AccountDeletionError(
        "Couldn't reach the server. Check your internet connection and try again.",
        true,
      );
    });
    const { user } = renderApp("/settings/account", new TestStore(), practitioner);
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete account" }));

    expect(
      await screen.findByText(
        "Couldn't reach the server. Check your internet connection and try again.",
      ),
    ).toBeTruthy();
    expect(practitioner.signOut).not.toHaveBeenCalled();
  });
});
