import { Button } from "heroui-native";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Svg, { Path } from "react-native-svg";
import { Text } from "@/components/text";
import { useThemeColors } from "@/theme/theme-colors";

/**
 * Where inline suggestions come from. Nothing ships a model yet; a source is
 * provided later. Return null for "nothing to suggest". Never log `text`.
 * The same shape as the desktop's, so one source can serve both apps.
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

/** Whether a suggestion source is provided. */
export function useHasSuggestionSource(): boolean {
  return useContext(SuggestionContext) !== null;
}

/** Ghost text after the typed text, in muted colour. Renders nothing without a suggestion. */
export function GhostText({ suggestion }: { suggestion: string | null }) {
  if (!suggestion) return null;
  return <Text className="font-normal text-muted">{suggestion}</Text>;
}

/**
 * The pill above the keyboard while a suggestion is showing; a tap appends it to the
 * section. Renders nothing without one.
 */
export function AcceptSuggestion({
  suggestion,
  onAccept,
}: {
  suggestion: string | null;
  onAccept: () => void;
}) {
  const colors = useThemeColors();
  if (!suggestion) return null;
  return (
    <Button
      variant="secondary"
      accessibilityLabel="Accept suggestion"
      accessibilityHint="Adds the suggested text to the note"
      className="min-h-11 self-start rounded-full border border-accent bg-accent-soft px-4"
      onPress={onAccept}
    >
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
        <Path
          d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"
          stroke={colors.textOnTint}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>
      <Button.Label className="text-accent-soft-foreground">Accept suggestion</Button.Label>
    </Button>
  );
}
