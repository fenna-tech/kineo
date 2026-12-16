import { AccountDeletionError } from "@kineo/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tauriAccountRpc } from "./accountRpc";

// A plain function rather than vi.fn's promise tracking, which reports a string
// rejection as unhandled even when the code under test catches it.
const calls: [string, unknown][] = [];
let answer: () => Promise<unknown> = async () => null;
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args: unknown) => {
    calls.push([command, args]);
    return answer();
  },
}));

beforeEach(() => {
  calls.length = 0;
});

async function failure(promise: Promise<unknown>): Promise<AccountDeletionError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof AccountDeletionError)) throw new Error("expected an AccountDeletionError");
  return error;
}

describe("tauriAccountRpc", () => {
  it("calls Rust with the function's name and the session token", async () => {
    answer = async () => "2027-03-16T12:00:00+00:00";
    const call = tauriAccountRpc(async () => "jwt");
    await expect(call("request_account_deletion")).resolves.toBe("2027-03-16T12:00:00+00:00");
    expect(calls).toEqual([["account_rpc", { name: "request_account_deletion", token: "jwt" }]]);
  });

  it("says to sign in again without a token, and never calls Rust", async () => {
    const call = tauriAccountRpc(async () => null);
    expect((await failure(call("account_deletion_date"))).message).toBe(
      "Your session has expired. Sign in again, then try again.",
    );
    expect(calls).toEqual([]);
  });

  it("turns Rust's errors into the shared wording", async () => {
    const call = tauriAccountRpc(async () => "jwt");
    answer = () => Promise.reject("offline");
    expect((await failure(call("account_deletion_date"))).offline).toBe(true);

    answer = () => Promise.reject("status:401");
    expect((await failure(call("account_deletion_date"))).message).toBe(
      "Your session has expired. Sign in again, then try again.",
    );
    answer = () => Promise.reject("status:500");
    expect((await failure(call("account_deletion_date"))).message).toContain(
      "Something went wrong.",
    );
  });
});
