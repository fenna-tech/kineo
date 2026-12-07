import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import {
  GhostText,
  NoteSuggestionProvider,
  resetShownProblems,
  SuggestionHint,
  SuggestionProblemLine,
  SuggestionUnavailableError,
  useNoteSuggestion,
  type SuggestionSource,
} from "./NoteSuggestion";

function Box() {
  const [text, setText] = useState("");
  const { suggestion, accept, dismiss, problem } = useNoteSuggestion(text, "Subjective");
  return (
    <div>
      <textarea
        aria-label="Note"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (suggestion && event.key === "Tab") {
            event.preventDefault();
            const added = accept();
            if (added) setText(text + added);
          } else if (suggestion && event.key === "Escape") dismiss();
        }}
      />
      <GhostText suggestion={suggestion} />
      <SuggestionHint suggestion={suggestion} />
      <SuggestionProblemLine problem={problem} />
    </div>
  );
}

function fakeSource(answer: string | null = " and climbs stairs.") {
  const suggest = vi.fn<SuggestionSource["suggest"]>(() => Promise.resolve(answer));
  return { suggest } satisfies SuggestionSource;
}

async function typeAndWait(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.type(screen.getByLabelText("Note"), text);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700);
  });
}

function setup(source: SuggestionSource | null) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(
    <NoteSuggestionProvider source={source}>
      <Box />
    </NoteSuggestionProvider>,
  );
  return user;
}

describe("note suggestions", () => {
  it("shows the hint row and ghost text after typing pauses", async () => {
    const source = fakeSource();
    try {
      const user = setup(source);
      await typeAndWait(user, "Walks well");
      expect(source.suggest).toHaveBeenCalledTimes(1);
      expect(source.suggest.mock.calls[0]?.[0]).toMatchObject({
        sectionLabel: "Subjective",
        text: "Walks well",
      });
      expect(screen.getByText("and climbs stairs.")).toBeTruthy();
      expect(screen.getByText("Suggestion")).toBeTruthy();
      expect(screen.getByText("Tab")).toBeTruthy();
      expect(screen.getByText("Esc")).toBeTruthy();
      expect(screen.getByText("Made on this computer")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("accepts with Tab", async () => {
    try {
      const user = setup(fakeSource());
      await typeAndWait(user, "Walks well");
      await user.keyboard("{Tab}");
      const box = screen.getByLabelText<HTMLTextAreaElement>("Note");
      expect(box.value).toBe("Walks well and climbs stairs.");
      expect(screen.queryByText("Suggestion")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("dismisses with Esc and doesn't ask again for the same text", async () => {
    const source = fakeSource();
    try {
      const user = setup(source);
      await typeAndWait(user, "Walks well");
      await user.keyboard("{Escape}");
      expect(screen.queryByText("Suggestion")).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(source.suggest).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Suggestion")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears the suggestion when typing continues, and aborts the stale request", async () => {
    const source = fakeSource();
    try {
      const user = setup(source);
      await typeAndWait(user, "Walks well");
      await user.type(screen.getByLabelText("Note"), "!");
      expect(screen.queryByText("Suggestion")).toBeNull();
      expect(source.suggest.mock.calls[0]?.[0].signal.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does nothing without a source, or when the source has nothing to say", async () => {
    try {
      const user = setup(null);
      await typeAndWait(user, "Walks well");
      expect(screen.queryByText("Suggestion")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    const quiet = fakeSource(null);
    try {
      document.body.innerHTML = "";
      const user = setup(quiet);
      await typeAndWait(user, "Walks");
      expect(quiet.suggest).toHaveBeenCalled();
      expect(screen.queryByText("Suggestion")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says once per session when suggestions can't run, then stays quiet", async () => {
    resetShownProblems();
    const failing = {
      suggest: vi.fn<SuggestionSource["suggest"]>(() =>
        Promise.reject(new SuggestionUnavailableError("lowMemory")),
      ),
    } satisfies SuggestionSource;
    const message = /low on memory/;
    try {
      const user = setup(failing);
      await typeAndWait(user, "Walks well");
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.queryByText("Suggestion")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    try {
      document.body.innerHTML = "";
      const user = setup(failing);
      await typeAndWait(user, "Walks");
      expect(screen.queryByText(message)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("points to Settings when the model won't run", async () => {
    resetShownProblems();
    const failing = {
      suggest: () => Promise.reject(new SuggestionUnavailableError("failed")),
    } satisfies SuggestionSource;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(
        <MemoryRouter>
          <NoteSuggestionProvider source={failing}>
            <Box />
          </NoteSuggestionProvider>
        </MemoryRouter>,
      );
      await typeAndWait(user, "Walks well");
      expect(screen.getByText(/aren't working right now/)).toBeTruthy();
      expect(screen.getByRole("link", { name: "Note suggestions" })).toHaveProperty(
        "href",
        expect.stringContaining("/settings/note-suggestions"),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
