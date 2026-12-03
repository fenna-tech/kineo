import { Button } from "@heroui/react";
import { ArrowLeft } from "@gravity-ui/icons";
import type { ReactNode } from "react";
import { LEGAL_LINKS, openInBrowser } from "../components/legal";
import { Wordmark } from "../components/Wordmark";

/**
 * The sign-in layout: the wordmark centred above one card, with an optional line
 * under the card, and Terms and Privacy links when `legal` is set.
 */
export function AuthCard({
  children,
  below,
  legal = false,
}: {
  children: ReactNode;
  below?: ReactNode;
  legal?: boolean;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-8 py-12 text-foreground">
      <Wordmark size={20} />
      <div className="flex w-full max-w-[360px] flex-col gap-4 rounded-lg border border-border bg-surface p-6">
        {children}
      </div>
      {below}
      {legal ? (
        <p className="flex items-center gap-3 text-xs text-muted">
          {LEGAL_LINKS.map((link) => (
            <Button
              key={link.href}
              variant="ghost"
              size="sm"
              className="h-6 min-w-0 px-1 text-xs text-muted"
              onPress={() => openInBrowser(link.href)}
            >
              {link.label}
            </Button>
          ))}
        </p>
      ) : null}
    </main>
  );
}

/** The title and the short line under it. */
export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-xl leading-7 font-semibold">{title}</h1>
      {children ? <p className="text-sm text-muted">{children}</p> : null}
    </div>
  );
}

/** A small "← Back" at the top of the card. */
export function AuthBack({ onPress }: { onPress: () => void }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-2 h-8 self-start px-2" onPress={onPress}>
      <ArrowLeft aria-hidden width={14} height={14} />
      Back
    </Button>
  );
}

/** The "or" line between the main button and Continue with Google. */
export function OrDivider() {
  return (
    <div aria-hidden className="flex items-center gap-3 text-xs text-muted">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
