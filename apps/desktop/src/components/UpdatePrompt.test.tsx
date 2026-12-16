import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastHost } from "./Toasts";
import { UPDATE_CHECK_INTERVAL_MS, UpdatePrompt } from "./UpdatePrompt";

const invoke = vi.hoisted(() => vi.fn<(command: string) => Promise<unknown>>());
vi.mock("@tauri-apps/api/core", () => ({ invoke, isTauri: () => true }));

function renderPrompt() {
  const user = userEvent.setup();
  render(
    <>
      <ToastHost />
      <UpdatePrompt />
    </>,
  );
  return { user };
}

describe("update prompt", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("shows nothing when this is the newest version", async () => {
    invoke.mockResolvedValue(null);
    renderPrompt();
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith("update_download");
    });
    expect(screen.queryByText(/is ready/)).toBeNull();
  });

  it("shows nothing when the check fails", async () => {
    invoke.mockRejectedValue(new Error("offline"));
    renderPrompt();
    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith("update_download");
    });
    expect(screen.queryByText(/is ready/)).toBeNull();
  });

  it("offers to restart once a new version has downloaded, and installs it", async () => {
    invoke.mockImplementation(async (command) => (command === "update_download" ? "0.1.7" : null));
    const { user } = renderPrompt();
    expect(await screen.findByText("Kineō 0.1.7 is ready")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Restart to update" }));
    expect(invoke).toHaveBeenCalledWith("update_install");
    await waitFor(() => {
      expect(screen.queryByText("Kineō 0.1.7 is ready")).toBeNull();
    });
  });

  it("says so when the update can't be installed", async () => {
    invoke.mockImplementation(async (command) => {
      if (command === "update_download") return "0.1.7";
      throw new Error("install failed");
    });
    const { user } = renderPrompt();
    await user.click(await screen.findByRole("button", { name: "Restart to update" }));
    expect(
      await screen.findByText("Couldn't install the update. Kineō will try again later."),
    ).toBeTruthy();
  });

  it("checks again later, without showing the same version twice", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      invoke.mockResolvedValue("0.2.0");
      renderPrompt();
      await screen.findByText("Kineō 0.2.0 is ready");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL_MS);
      });
      expect(invoke).toHaveBeenCalledTimes(2);
      expect(screen.getAllByText("Kineō 0.2.0 is ready")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the update again at the next check after the toast is closed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      invoke.mockResolvedValue("0.3.0");
      const { user } = renderPrompt();
      await screen.findByText("Kineō 0.3.0 is ready");
      await user.click(screen.getByRole("button", { name: /close/i }));
      await waitFor(() => {
        expect(screen.queryByText("Kineō 0.3.0 is ready")).toBeNull();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(UPDATE_CHECK_INTERVAL_MS);
      });
      expect(await screen.findByText("Kineō 0.3.0 is ready")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
