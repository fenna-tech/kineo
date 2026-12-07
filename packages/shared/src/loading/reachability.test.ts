import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchReachability, withReachability } from "./reachability";

const OPTIONS = { intervalMs: 1000, timeoutMs: 500, misses: 2 };

/** A probe that answers, fails, or never answers ("hang"), in turn; then answers. */
function probeOf(answers: Array<"ok" | "fail" | "hang">) {
  return vi.fn<() => Promise<void>>(() => {
    const answer = answers.shift() ?? "ok";
    if (answer === "ok") return Promise.resolve();
    if (answer === "fail") return Promise.reject(new Error("network"));
    return new Promise<void>(() => {});
  });
}

describe("watchReachability", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("says nothing while the server answers", async () => {
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probeOf([]), onChange, OPTIONS);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("notices a server that stops answering, after two misses in a row", async () => {
    const probe = probeOf(["ok", "hang", "hang", "hang"]);
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probe, onChange, OPTIONS);

    // ok at 0; hang from 1000, missed at 1500; hang from 2500, missed at 3000.
    await vi.advanceTimersByTimeAsync(2999);
    expect(onChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onChange.mock.calls).toEqual([[false]]);
    stop();
  });

  it("counts failed checks as misses too", async () => {
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probeOf(["fail", "fail"]), onChange, OPTIONS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(onChange.mock.calls).toEqual([[false]]);
    stop();
  });

  it("ignores a single miss", async () => {
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probeOf(["ok", "hang", "ok", "fail", "ok"]), onChange, OPTIONS);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("says when the server answers again", async () => {
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probeOf(["fail", "fail", "fail", "ok"]), onChange, OPTIONS);
    await vi.advanceTimersByTimeAsync(5000);
    expect(onChange.mock.calls).toEqual([[false], [true]]);
    stop();
  });

  it("stops checking and reporting once stopped", async () => {
    const probe = probeOf(["hang", "hang", "hang"]);
    const onChange = vi.fn<(reachable: boolean) => void>();
    const stop = watchReachability(probe, onChange, OPTIONS);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("withReachability", () => {
  const online = { hasSynced: true, connected: true };

  it("leaves the status alone while the server answers", () => {
    expect(withReachability(online, true)).toBe(online);
  });

  it("shows offline while the server doesn't answer", () => {
    expect(withReachability(online, false)).toEqual({ hasSynced: true, connected: false });
  });

  it("keeps an unknown or already-offline status as it is", () => {
    const offline = { hasSynced: true, connected: false };
    expect(withReachability(null, false)).toBeNull();
    expect(withReachability(offline, false)).toBe(offline);
  });
});
