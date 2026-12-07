import { REACHABILITY_TIMEOUT_MS } from "@kineo/shared";
import { SYNC_URL } from "./connector";

/**
 * Resolves if the sync server answers at all. Any HTTP answer counts, even its 404
 * for this unlisted path: the point is whether anything comes back, without a token
 * or loading the server. No answer in time, or no network, rejects.
 */
export async function probeSyncServer(fetchFn: typeof fetch = fetch): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REACHABILITY_TIMEOUT_MS);
  try {
    await fetchFn(`${SYNC_URL}/probes/liveness`, {
      method: "HEAD",
      cache: "no-store",
      signal: abort.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
