import { Sparkles } from "@gravity-ui/icons";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/**
 * Where inline suggestions come from. Nothing ships a model yet; a source is
 * provided later. Return null for "nothing to suggest". Never log `text`.
 */
export interface SuggestionSource {
  suggest(context: {
    sectionLabel: string;
    text: string;
    signal: AbortSignal;
  }): Promise<string | null>;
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
export function useNoteSuggestion(text: string, sectionLabel: string) {
  const source = useContext(SuggestionContext);
  const [state, setState] = useState<{ forText: string; value: string } | null>(null);
  const dismissedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!source || text.trim() === "" || dismissedFor.current === text) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      source
        .suggest({ sectionLabel, text, signal: controller.signal })
        .then((value) => {
          if (controller.signal.aborted) return;
          setState(value ? { forText: text, value } : null);
        })
        .catch(() => {
          // A failed or aborted request just means no suggestion.
          if (!controller.signal.aborted) setState(null);
        });
    }, SUGGESTION_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, text, sectionLabel]);

  const suggestion = state && state.forText === text ? state.value : null;

  const accept = useCallback((): string | null => {
    const accepted = suggestion;
    setState(null);
    return accepted;
  }, [suggestion]);

  const dismiss = useCallback(() => {
    dismissedFor.current = text;
    setState(null);
  }, [text]);

  return { suggestion, accept, dismiss };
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
      <span className="ml-auto text-xs">On-device · nothing leaves this computer</span>
    </div>
  );
}
