import { describe, expect, it, vi } from "vitest";
import { SYNC_URL } from "./connector";
import { probeSyncServer } from "./probe";

describe("probeSyncServer", () => {
  it("counts any answer from the sync server, even a 404", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }));
    await expect(probeSyncServer(fetchFn)).resolves.toBeUndefined();
    expect(fetchFn).toHaveBeenCalledWith(
      `${SYNC_URL}/probes/liveness`,
      expect.objectContaining({ method: "HEAD" }),
    );
  });

  it("fails when there's no network", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(probeSyncServer(fetchFn)).rejects.toThrow("Network request failed");
  });
});
