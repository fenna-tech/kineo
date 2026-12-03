import { Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import { Wordmark } from "./Wordmark";

/**
 * A full-window wait: the kineo mark, the wordmark, a small spinner, and a short
 * status message (announced once to screen readers). Used while signing in and the
 * first sync. Without a message it says "Opening your practice…".
 */
export function Splash({
  label,
  children,
}: {
  /** What the spinner is for, for screen readers. */
  label: string;
  /** The message, if there is one. */
  children?: ReactNode;
}) {
  return (
    <main
      aria-busy="true"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-8 text-center text-foreground"
    >
      <span
        aria-hidden
        className="flex size-11 items-center justify-center rounded-xl bg-accent text-xl font-semibold text-accent-foreground"
      >
        k
      </span>
      <Wordmark size={20} />
      <div className="flex items-center gap-2 text-sm text-muted">
        <Spinner size="sm" aria-label={label} />
        <span>Opening your practice…</span>
      </div>
      {children ? (
        <div role="status" className="flex max-w-sm flex-col gap-1.5">
          {children}
        </div>
      ) : null}
    </main>
  );
}
