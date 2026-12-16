import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_DELETION_FAILED,
  ACCOUNT_DELETION_OFFLINE,
  ACCOUNT_DELETION_SIGNED_OUT,
  AccountDeletionError,
  accountDeletionDate,
  cancelAccountDeletion,
  deleteAccountConfirmation,
  expectedDeletionDate,
  fetchAccountRpc,
  formatDeletionDate,
  pendingDeletionMessage,
  requestAccountDeletion,
  type AccountFetch,
  type CallAccountRpc,
} from "./deletion";

const API = "https://kineo.example/rest/v1";

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe("fetchAccountRpc", () => {
  it("posts to the RPC with the session token", async () => {
    const fetchImpl = vi.fn<AccountFetch>(async () => jsonResponse("2027-03-16T12:00:00+00:00"));
    const call = fetchAccountRpc(fetchImpl, API, async () => "jwt");
    await expect(call("request_account_deletion")).resolves.toBe("2027-03-16T12:00:00+00:00");
    expect(fetchImpl).toHaveBeenCalledWith(`${API}/rpc/request_account_deletion`, {
      method: "POST",
      headers: { Authorization: "Bearer jwt", "Content-Type": "application/json" },
      body: "{}",
    });
  });

  it("says to sign in again without a token, and never calls the server", async () => {
    const fetchImpl = vi.fn<AccountFetch>();
    const call = fetchAccountRpc(fetchImpl, API, async () => null);
    await expect(call("account_deletion_date")).rejects.toThrow(ACCOUNT_DELETION_SIGNED_OUT);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("marks a network failure as offline", async () => {
    const call = fetchAccountRpc(
      async () => {
        throw new TypeError("Network request failed");
      },
      API,
      async () => "jwt",
    );
    const error = await call("account_deletion_date").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AccountDeletionError);
    expect((error as AccountDeletionError).offline).toBe(true);
    expect((error as Error).message).toBe(ACCOUNT_DELETION_OFFLINE);
  });

  it("words server errors for the practitioner", async () => {
    const expired = fetchAccountRpc(
      async () => jsonResponse({}, 401),
      API,
      async () => "jwt",
    );
    await expect(expired("cancel_account_deletion")).rejects.toThrow(ACCOUNT_DELETION_SIGNED_OUT);
    const broken = fetchAccountRpc(
      async () => jsonResponse({}, 500),
      API,
      async () => "jwt",
    );
    await expect(broken("cancel_account_deletion")).rejects.toThrow(ACCOUNT_DELETION_FAILED);
  });

  it("refuses any other function name", async () => {
    const fetchImpl = vi.fn<AccountFetch>();
    const call = fetchAccountRpc(fetchImpl, API, async () => "jwt");
    await expect(call("purge_account" as never)).rejects.toThrow(ACCOUNT_DELETION_FAILED);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("the account deletion calls", () => {
  it("returns the deletion date, or null when none is waiting", async () => {
    const waiting: CallAccountRpc = async () => "2027-03-16T12:00:00+00:00";
    const none: CallAccountRpc = async () => null;
    await expect(accountDeletionDate(waiting)).resolves.toBe("2027-03-16T12:00:00+00:00");
    await expect(accountDeletionDate(none)).resolves.toBeNull();
  });

  it("treats a request without a date as a failure", async () => {
    await expect(requestAccountDeletion(async () => null)).rejects.toThrow(ACCOUNT_DELETION_FAILED);
    await expect(requestAccountDeletion(async () => "not a date")).rejects.toThrow(
      ACCOUNT_DELETION_FAILED,
    );
  });

  it("cancels through cancel_account_deletion", async () => {
    const call = vi.fn<CallAccountRpc>(async () => true);
    await cancelAccountDeletion(call);
    expect(call).toHaveBeenCalledWith("cancel_account_deletion");
  });
});

describe("the wording", () => {
  it("expects the deletion 90 days from now", () => {
    const now = new Date(2026, 11, 16, 10, 0);
    expect(formatDeletionDate(expectedDeletionDate(now))).toBe("16 Mar 2027");
  });

  it("names the date in the confirmation and the waiting screen", () => {
    const date = new Date(2027, 2, 16, 12).toISOString();
    expect(deleteAccountConfirmation(date).body).toContain("on 16 Mar 2027.");
    expect(deleteAccountConfirmation(date).body).toContain("support@fenna.tech");
    expect(pendingDeletionMessage(date, "phone")).toEqual({
      title: "Your account is set to be deleted",
      body: "Your practice will be deleted from our server on 16 Mar 2027. Keep your account to carry on using Kineō on this phone.",
    });
  });
});
