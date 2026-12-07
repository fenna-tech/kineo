import { CircleInfo, Sparkles } from "@gravity-ui/icons";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";

/**
 * Where inline suggestions come from. Return null for "nothing to suggest"; throw
 * SuggestionUnavailableError when suggestions can't run right now. Never log `text`.
 */
export interface SuggestionSource {
  suggest(context: {
    sectionLabel: string;
    text: string;
    signal: AbortSignal;
  }): Promise<string | null>;
  /** Get ready ahead of the first suggestion, as a note box gets focus. */
  warm?(): void;
}

/** Why suggestions can't run right now. */
export type SuggestionProblem = "lowMemory" | "failed";

export class SuggestionUnavailableError extends Error {
  constructor(readonly problem: SuggestionProblem) {
    super("Suggestions aren't available right now.");
  }
}

// Each problem is shown once per session, then suggestions just stay quiet.
const shownProblems = new Set<SuggestionProblem>();

/** For tests: show problems again. */
export function resetShownProblems(): void {
  shownProblems.clear();
}

const SuggestionContext = createContext<SuggestionSource | null>(null);

/** Gives the note editor a suggestion source. Without one, no suggestions appear. */
export function NoteSuggestionProvider({
  source,
  children,
}: {
  source: SuggestionSource | null;
  children: ReactNode;
}) {
  return <SuggestionContext.Provider value={source}>{children}</SuggestionContext.Provider>;
}

/** How long typing must pause before a suggestion is asked for. */
export const SUGGESTION_DELAY_MS = 600;

/**
 * The suggestion for the text so far. It asks the source after typing pauses and
 * aborts a request that's gone stale. `accept` returns the suggestion (to append to
 * the text) and clears it; `dismiss` just clears it. Typing clears it at once.
 */
export function useNoteSuggestion(text: string, sectionLabel: string, enabled = true) {
  const source = useContext(SuggestionContext);
  const [state, setState] = useState<{ forText: string; value: string } | null>(null);
  const [problem, setProblem] = useState<SuggestionProblem | null>(null);
  const dismissedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!source || !enabled || text.trim() === "" || dismissedFor.current === text) {
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      source
        .suggest({ sectionLabel, text, signal: controller.signal })
        .then((value) => {
          if (controller.signal.aborted) return;
          setState(value ? { forText: text, value } : null);
        })
        .catch((error: unknown) => {
          // A failed or aborted request just means no suggestion.
          if (controller.signal.aborted) return;
          setState(null);
          if (error instanceof SuggestionUnavailableError && !shownProblems.has(error.problem)) {
            shownProblems.add(error.problem);
            setProblem(error.problem);
          }
        });
    }, SUGGESTION_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, enabled, text, sectionLabel]);

  const suggestion = enabled && state && state.forText === text ? state.value : null;

  const accept = useCallback((): string | null => {
    const accepted = suggestion;
    setState(null);
    return accepted;
  }, [suggestion]);

  const dismiss = useCallback(() => {
    dismissedFor.current = text;
    setState(null);
  }, [text]);

  const warm = useCallback(() => source?.warm?.(), [source]);

  return { suggestion, accept, dismiss, warm, problem: source ? problem : null };
}

/** Whether a suggestion source is provided (the hint row is hidden without one). */
export function useHasSuggestionSource(): boolean {
  return useContext(SuggestionContext) !== null;
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-border bg-default px-1.5 py-0.5 font-sans text-xs text-foreground">
      {children}
    </kbd>
  );
}

/** Ghost text after the typed text, in muted colour. Renders nothing without a suggestion. */
export function GhostText({ suggestion }: { suggestion: string | null }) {
  if (!suggestion) return null;
  return (
    <span aria-hidden className="text-muted">
      {suggestion}
    </span>
  );
}

/** The row under a section while a suggestion is showing. Nothing renders without one. */
export function SuggestionHint({ suggestion }: { suggestion: string | null }) {
  if (!suggestion) return null;
  return (
    <div className="flex min-h-9 items-center gap-2 text-sm text-muted">
      <Sparkles aria-hidden className="size-4 shrink-0" />
      <span>Suggestion</span>
      <Key>Tab</Key>
      <span>to accept</span>
      <Key>Esc</Key>
      <span>to dismiss</span>
      <span className="ml-auto text-xs">Made on this computer</span>
    </div>
  );
}

const PROBLEM_TEXT: Record<SuggestionProblem, ReactNode> = {
  lowMemory:
    "Suggestions are paused because this computer is low on memory. They'll come back once other apps free some up.",
  failed: (
    <>
      Suggestions aren't working right now. Restart Kineō, or check{" "}
      <Link to="/settings/note-suggestions" className="text-accent underline">
        Note suggestions
      </Link>{" "}
      in Settings.
    </>
  ),
};

/** The quiet line under a note box when suggestions can't run. Shown once per session. */
export function SuggestionProblemLine({ problem }: { problem: SuggestionProblem | null }) {
  if (!problem) return null;
  return (
    <p role="status" className="flex min-h-9 items-center gap-2 text-sm text-muted">
      <CircleInfo aria-hidden className="size-4 shrink-0" />
      <span>{PROBLEM_TEXT[problem]}</span>
    </p>
  );
}
