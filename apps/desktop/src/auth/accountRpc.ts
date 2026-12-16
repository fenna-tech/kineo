import {
  ACCOUNT_DELETION_FAILED,
  ACCOUNT_DELETION_OFFLINE,
  ACCOUNT_DELETION_SIGNED_OUT,
  AccountDeletionError,
  accountRpcStatusMessage,
  type CallAccountRpc,
} from "@kineo/shared";
import { invoke } from "@tauri-apps/api/core";

/**
 * The server's account deletion functions, through Rust (src-tauri/src/account.rs),
 * with the Clerk session token from `token`. Rust's error codes become the shared
 * wording.
 */
export function tauriAccountRpc(token: () => Promise<string | null>): CallAccountRpc {
  return async (name) => {
    const jwt = await token();
    if (!jwt) throw new AccountDeletionError(ACCOUNT_DELETION_SIGNED_OUT);
    try {
      return await invoke<unknown>("account_rpc", { name, token: jwt });
    } catch (error) {
      if (error === "offline") throw new AccountDeletionError(ACCOUNT_DELETION_OFFLINE, true);
      const status = typeof error === "string" ? /^status:(\d+)$/.exec(error) : null;
      throw new AccountDeletionError(
        status ? accountRpcStatusMessage(Number(status[1])) : ACCOUNT_DELETION_FAILED,
      );
    }
  };
}
