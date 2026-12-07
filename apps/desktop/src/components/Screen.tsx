import { ArrowLeft } from "@gravity-ui/icons";
import { personWords, resolvedPersonTerm } from "@kineo/shared";
import { useCallback, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useOptionalPracticeData } from "../data/PracticeStoreProvider";
import { Sidebar } from "./Sidebar";

interface ScreenProps {
  /** The screen's heading. Anything that isn't text is a loading placeholder for it. */
  title: ReactNode;
  /** Above the heading: small text such as today's date on Home, or an invoice's status tag. */
  eyebrow?: ReactNode;
  /** A larger heading, for an amount (an invoice's total on its detail screen). */
  large?: boolean;
  /** Beside the heading, such as a draft's status tag and "Saved on this device". */
  aside?: ReactNode;
  /** A quiet line under the heading, such as "Last visit 4 Nov · Right ankle". */
  subtitle?: string | null;
  /** Show the back link above the heading, named for the screen it leaves to. Screens the sidebar opens directly (Home, Patients, Invoices, Ready to invoice, Funding) leave it out; every other screen has one. */
  back?: boolean;
  /** Optional handler when the back link is pressed. If omitted, navigates back. */
  onBack?: (() => void) | undefined;
  /** The actions at the right of the header; at most one is the primary (filled) button. */
  action?: ReactNode;
  /** Use the full content width, for screens with a side-by-side layout or preview. */
  wide?: boolean;
  /** Keep the header band (and its action) pinned at the top while a long screen scrolls. */
  pinHeader?: boolean;
  children?: ReactNode;
}

/** The screen a back link returns to, by name: the parent of the current route. */
export function parentLabel(pathname: string, patientsLabel: string): string {
  if (pathname.startsWith("/patients/")) return patientsLabel;
  if (pathname.startsWith("/invoices/")) return "Invoices";
  if (pathname.startsWith("/settings/funding-types/")) return "Funding";
  if (pathname.startsWith("/settings/")) return "Settings";
  return "Home";
}

/**
 * Layout for every desktop screen: the sidebar on the left, then a header band (back
 * link, heading, actions) over the content. There is no top bar.
 */
export function Screen({
  title,
  eyebrow,
  large = false,
  aside,
  subtitle,
  back = false,
  onBack,
  action,
  wide = false,
  pinHeader = false,
  children,
}: ScreenProps) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        <div
          className={`border-b border-border bg-surface px-8 py-6 ${pinHeader ? "sticky top-0 z-20" : ""}`}
        >
          <div className="flex items-start justify-between gap-6">
            <div className={`flex min-w-0 flex-col ${large ? "items-start gap-2" : "gap-1"}`}>
              {back ? <BackLink onBack={onBack} /> : null}
              {typeof eyebrow === "string" ? (
                <p className="text-sm text-muted">{eyebrow}</p>
              ) : (
                (eyebrow ?? null)
              )}
              {typeof title === "string" ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h1
                    className={
                      large
                        ? "text-[34px] leading-tight font-bold tracking-tight tabular-nums"
                        : "text-xl leading-7 font-semibold"
                    }
                  >
                    {title}
                  </h1>
                  {aside}
                </div>
              ) : (
                <div aria-hidden="true" className="flex h-7 items-center">
                  {title}
                </div>
              )}
              {subtitle ? (
                <p className={large ? "text-[15px] text-muted" : "text-sm text-muted"}>
                  {subtitle}
                </p>
              ) : null}
            </div>
            {action ? <div className="flex flex-none items-center gap-2">{action}</div> : null}
          </div>
        </div>
        <div className={`flex w-full flex-col gap-6 p-8 ${wide ? "" : "max-w-3xl"}`}>
          {children}
        </div>
      </main>
    </div>
  );
}

export function useGoBack(): () => void {
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback(() => {
    // "default" means this is the first screen shown, so there's nothing to go back
    // to; go Home instead of doing nothing.
    if (location.key === "default") {
      void navigate("/");
    } else {
      void navigate(-1);
    }
  }, [location.key, navigate]);
}

function BackLink({ onBack }: { onBack?: (() => void) | undefined }) {
  const goBack = useGoBack();
  const { pathname } = useLocation();
  const data = useOptionalPracticeData();
  const patients = personWords(data ? resolvedPersonTerm(data.settings) : "patient").Plural;
  const parent = parentLabel(pathname, patients);

  return (
    <button
      type="button"
      aria-label={`Back to ${parent}`}
      onClick={onBack ?? goBack}
      className="-my-2 -ml-1 flex min-h-8 items-center gap-1 rounded px-1 text-[13px] leading-[18px] text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
    >
      <ArrowLeft width={13} height={13} aria-hidden />
      {parent}
    </button>
  );
}
