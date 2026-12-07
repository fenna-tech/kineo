import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncDot, syncDotLabel, watchPendingChanges } from "./syncDot";

describe("syncDot", () => {
  it("shows nothing before there's a status", () => {
    expect(syncDot(null, false)).toBeNull();
    expect(syncDot(null, true)).toBeNull();
  });

  it("shows nothing once everything has synced", () => {
    expect(syncDot({ hasSynced: true, connected: true }, false)).toBeNull();
    expect(syncDot({ hasSynced: true, connected: true, uploadRefused: false }, false)).toBeNull();
  });

  it("shows pending while changes wait to upload or the first sync runs", () => {
    expect(syncDot({ hasSynced: true, connected: true }, true)).toBe("pending");
    expect(syncDot({ hasSynced: false, connected: true }, false)).toBe("pending");
  });

  it("shows offline whenever the server can't be reached, pending changes or not", () => {
    expect(syncDot({ hasSynced: true, connected: false }, false)).toBe("offline");
    expect(syncDot({ hasSynced: true, connected: false }, true)).toBe("offline");
    expect(syncDot({ hasSynced: false, connected: false }, false)).toBe("offline");
  });

  it("shows refused above everything else", () => {
    expect(syncDot({ hasSynced: true, connected: true, uploadRefused: true }, false)).toBe(
      "refused",
    );
    expect(syncDot({ hasSynced: true, connected: false, uploadRefused: true }, true)).toBe(
      "refused",
    );
  });
});

describe("syncDotLabel", () => {
  it("says what each dot means, naming the device", () => {
    expect(syncDotLabel("pending", "phone")).toBe("Syncing changes");
    expect(syncDotLabel("offline", "phone")).toBe("Offline. Changes are saved on this phone.");
    expect(syncDotLabel("offline", "computer")).toBe(
      "Offline. Changes are saved on this computer.",
    );
    expect(syncDotLabel("refused", "computer")).toBe("Changes not saved. Kineō will keep trying.");
  });
});

describe("watchPendingChanges", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("reports the first answer and then only changes", async () => {
    const answers = [true, true, false, false, true];
    const check = vi.fn<() => Promise<boolean>>(async () => answers.shift() ?? true);
    const onChange = vi.fn<(pending: boolean) => void>();
    const stop = watchPendingChanges(check, onChange, 1000);

    await vi.advanceTimersByTimeAsync(0);
    expect(onChange.mock.calls).toEqual([[true]]);
    await vi.advanceTimersByTimeAsync(4000);
    expect(onChange.mock.calls).toEqual([[true], [false], [true]]);
    stop();
  });

  it("keeps the last answer when a check fails", async () => {
    const check = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error("busy"))
      .mockResolvedValueOnce(true);
    const onChange = vi.fn<(pending: boolean) => void>();
    const stop = watchPendingChanges(check, onChange, 1000);

    await vi.advanceTimersByTimeAsync(2000);
    expect(check).toHaveBeenCalledTimes(3);
    expect(onChange.mock.calls).toEqual([[true]]);
    stop();
  });

  it("stops checking and reporting once stopped", async () => {
    const check = vi.fn<() => Promise<boolean>>(async () => true);
    const onChange = vi.fn<(pending: boolean) => void>();
    const stop = watchPendingChanges(check, onChange, 1000);
    stop();

    await vi.advanceTimersByTimeAsync(3000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
