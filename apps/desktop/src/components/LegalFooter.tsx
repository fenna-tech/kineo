import { accountRequestMailto, feedbackMailto } from "@kineo/shared";
import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { LEGAL_LINKS, openInBrowser, openMailto } from "./legal";

/** The bottom of Settings: Terms, Privacy, feedback and account links, and the app version. */
export function LegalFooter() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    // Outside the Tauri window (tests, a plain browser) there's no version; hide the line.
    getVersion().then(
      (value) => {
        if (current) setVersion(value);
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, []);
  const linkClass =
    "text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-focus";

  return (
    <footer className="flex flex-col items-center gap-2 pt-4">
      <nav aria-label="Legal" className="flex gap-4 text-sm">
        {LEGAL_LINKS.map(({ label, href }) => (
          <a
            key={href}
            href={href}
            className={linkClass}
            onClick={(event) => {
              event.preventDefault();
              openInBrowser(href);
            }}
          >
            {label}
          </a>
        ))}
        <a
          href={feedbackMailto("Kineō", version ?? "")}
          className={linkClass}
          onClick={(event) => {
            event.preventDefault();
            openMailto(feedbackMailto("Kineō", version ?? ""));
          }}
        >
          Send feedback
        </a>
        <a
          href={accountRequestMailto("Kineō", version ?? "")}
          className={linkClass}
          onClick={(event) => {
            event.preventDefault();
            openMailto(accountRequestMailto("Kineō", version ?? ""));
          }}
        >
          Close account or get your data
        </a>
      </nav>
      {version ? <p className="text-xs text-muted">Kineō {version}</p> : null}
    </footer>
  );
}
