import { act, screen } from "@testing-library/react";
import { createDemoPractice } from "@kineo/data/demo";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../test/render";
import { TestStore } from "../test/testStore";
import {
  NOTE_SUGGESTIONS_STORAGE_KEY,
  noteSuggestionsOn,
  timeLeft,
  type ModelStatus,
} from "./NoteSuggestionsSection";

const { invoke, listen } = vi.hoisted(() => ({
  invoke: vi.fn<(command: string) => Promise<unknown>>(),
  listen:
    vi.fn<
      (event: string, handler: (event: { payload: ModelStatus }) => void) => Promise<() => void>
    >(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => false }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));

const GB = 1e9;
const TOTAL = 3_106_738_272;
const BIG_MACHINE = 16 * 1024 ** 3;

let emit: (status: ModelStatus) => void = () => undefined;

/** Mocks the Tauri commands: the model starts in `status` on a machine with `memory`. */
function mockModel(status: ModelStatus, memory = BIG_MACHINE) {
  invoke.mockImplementation((command) => {
    if (command === "model_status") return Promise.resolve(status);
    if (command === "model_machine_memory") return Promise.resolve(memory);
    return Promise.resolve(undefined);
  });
}

function open(store = new TestStore()) {
  return renderApp("/settings/note-suggestions", store);
}

beforeEach(() => {
  window.localStorage.clear();
  listen.mockImplementation(
    (_event: string, handler: (event: { payload: ModelStatus }) => void) => {
      emit = (payload) => act(() => handler({ payload }));
      return Promise.resolve(() => undefined);
    },
  );
});

afterEach(() => {
  invoke.mockReset();
  listen.mockReset();
});

describe("Note suggestions settings", () => {
  it("is in the settings nav after Note templates", async () => {
    mockModel({ state: "absent" });
    open();
    const links = (await screen.findAllByRole("link")).map((link) => link.textContent);
    expect(links.indexOf("Note suggestions")).toBe(links.indexOf("Note templates") + 1);
  });

  it("explains the feature and downloads the model, leaving suggestions off", async () => {
    mockModel({ state: "absent" });
    const { user } = open();
    await screen.findByText("Stays on this computer.");
    expect(screen.getByText("One download of 3.1 GB.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Download model" }));
    expect(invoke).toHaveBeenCalledWith("model_download");
    expect(noteSuggestionsOn()).toBe(false);
  });

  it("shows progress, time left, and pauses or cancels", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(0);
      mockModel({ state: "downloading", done: 0.5 * GB, total: TOTAL });
      const { user } = open();
      await screen.findByText("Downloading… 0.5 GB of 3.1 GB");
      expect(screen.getByRole("progressbar", { name: "Download progress" })).toBeTruthy();
      vi.setSystemTime(10_000);
      emit({ state: "downloading", done: 0.6 * GB, total: TOTAL });
      expect(screen.getByText(/0\.6 GB of 3\.1 GB · about \d+ min left/)).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Pause" }));
      expect(invoke).toHaveBeenCalledWith("model_pause");
      await user.click(screen.getByRole("button", { name: "Cancel download" }));
      expect(invoke).toHaveBeenCalledWith("model_cancel");
    } finally {
      vi.useRealTimers();
    }
  });

  it("resumes a paused download", async () => {
    mockModel({ state: "paused", done: 1.2 * GB, total: TOTAL });
    const { user } = open();
    await screen.findByText("Paused at 1.2 GB of 3.1 GB");
    await user.click(screen.getByRole("button", { name: "Resume download" }));
    expect(invoke).toHaveBeenCalledWith("model_download");
  });

  it("says it's checking the download", async () => {
    mockModel({ state: "verifying" });
    open();
    expect(
      await screen.findByText("Checking the download… This takes a few seconds."),
    ).toBeTruthy();
  });

  it("explains a dropped download and tries again", async () => {
    mockModel({ state: "failed", failure: { reason: "network" }, done: 1.2 * GB, total: TOTAL });
    const { user } = open();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The download stopped at 1.2 GB. Check your connection, then try again. It picks up where it left off.",
    );
    expect(screen.getByRole("button", { name: "Cancel download" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(invoke).toHaveBeenCalledWith("model_download");
  });

  it("says how much space to free", async () => {
    mockModel({
      state: "failed",
      failure: { reason: "noSpace", needed: 2.4 * GB },
      done: 0,
      total: TOTAL,
    });
    open();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Not enough space on this computer. Free up 2.4 GB more, then try again.",
    );
    expect(screen.queryByRole("button", { name: "Cancel download" })).toBeNull();
  });

  it("says a damaged download was deleted", async () => {
    mockModel({ state: "failed", failure: { reason: "damaged" }, done: 0, total: TOTAL });
    open();
    expect((await screen.findByRole("alert")).textContent).toContain("damaged");
  });

  it("says when this computer has too little memory", async () => {
    mockModel({ state: "absent" }, 4 * 1024 ** 3);
    open();
    expect(await screen.findByText(/This one has/)).toBeTruthy();
    expect(screen.getByText("4 GB")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download model" })).toBeNull();
  });

  it("turns suggestions on and off once downloaded, keeping the model", async () => {
    mockModel({ state: "ready", bytes: TOTAL });
    const { user } = open();
    const toggle = await screen.findByRole("switch", { name: "Suggest while you write" });
    expect(screen.getByText(/The model is downloaded/)).toBeTruthy();
    await user.click(toggle);
    expect(window.localStorage.getItem(NOTE_SUGGESTIONS_STORAGE_KEY)).toBe("on");
    expect(screen.getByText(/Suggestions appear as you write notes/)).toBeTruthy();
    await user.click(toggle);
    expect(noteSuggestionsOn()).toBe(false);
    expect(invoke).not.toHaveBeenCalledWith("model_remove");
  });

  it("explains where suggestions come from before any notes are saved", async () => {
    window.localStorage.setItem(NOTE_SUGGESTIONS_STORAGE_KEY, "on");
    mockModel({ state: "ready", bytes: TOTAL });
    open(new TestStore({ ...createDemoPractice(), visits: [], visitItems: [] }));
    expect(await screen.findByText(/Until you've saved some notes/)).toBeTruthy();
  });

  it("removes the model after asking, and turns suggestions off", async () => {
    window.localStorage.setItem(NOTE_SUGGESTIONS_STORAGE_KEY, "on");
    mockModel({ state: "ready", bytes: TOTAL });
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Remove model" }));
    await screen.findByText("Remove the suggestion model?");
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(invoke).not.toHaveBeenCalledWith("model_remove");
    await user.click(screen.getByRole("button", { name: "Remove model" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(
      [...dialog.querySelectorAll("button")].find((b) => b.textContent?.includes("Remove model"))!,
    );
    expect(invoke).toHaveBeenCalledWith("model_remove");
    expect(noteSuggestionsOn()).toBe(false);
  });

  it("says when it can't check the model", async () => {
    invoke.mockRejectedValue(new Error("no app"));
    open();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't check");
  });
});

describe("timeLeft", () => {
  it("waits for a few seconds of progress", () => {
    expect(timeLeft({ at: 0, done: 0 }, { at: 2000, done: 100 }, 1000)).toBeNull();
    expect(timeLeft({ at: 0, done: 0 }, { at: 5000, done: 0 }, 1000)).toBeNull();
  });

  it("rounds up to whole minutes", () => {
    // 100 bytes in 10 s, 3000 left: 300 s.
    expect(timeLeft({ at: 0, done: 0 }, { at: 10_000, done: 100 }, 3100)).toBe("about 5 min left");
    expect(timeLeft({ at: 0, done: 0 }, { at: 10_000, done: 100 }, 200)).toBe(
      "less than a minute left",
    );
  });
});
