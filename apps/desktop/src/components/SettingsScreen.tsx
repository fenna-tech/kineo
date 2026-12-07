import { CircleExclamation } from "@gravity-ui/icons";
import { AlertDialog, Button } from "@heroui/react";
import { profileProblem } from "@kineo/shared";
import type { ReactNode } from "react";
import { Link, useBlocker, useLocation } from "react-router";
import { useOptionalPracticeData } from "../data/PracticeStoreProvider";
import { Sidebar } from "./Sidebar";

/** One place in the settings nav. `paths` are the routes that mark it as current. */
interface SettingsSection {
  label: string;
  to: string;
  paths: readonly string[];
}

/** The settings nav, in order. Funding types is a link to its own screens. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { label: "Practice profile", to: "/settings/practice", paths: ["/settings/practice"] },
  { label: "Your profile", to: "/settings/profile", paths: ["/settings/profile"] },
  { label: "Price list and tax", to: "/settings/price-list", paths: ["/settings/price-list"] },
  {
    label: "Invoice numbers",
    to: "/settings/invoice-numbers",
    paths: ["/settings/invoice-numbers"],
  },
  { label: "Invoice style", to: "/settings/invoice-style", paths: ["/settings/invoice-style"] },
  { label: "Note templates", to: "/settings/note-templates", paths: ["/settings/note-templates"] },
  {
    label: "Note suggestions",
    to: "/settings/note-suggestions",
    paths: ["/settings/note-suggestions"],
  },
  { label: "Funding types", to: "/settings/funding-types", paths: [] },
  { label: "Appearance and account", to: "/settings/account", paths: ["/settings/account"] },
];

/** A settings card: 8px corners and a 1px border, no shadow. */
export const SETTINGS_CARD = "flex flex-col gap-4 rounded-lg border border-border bg-surface p-5";

const navItemClass =
  "flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm text-muted hover:bg-(--muted-fill) hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus aria-[current=page]:bg-(--muted-fill) aria-[current=page]:font-medium aria-[current=page]:text-foreground";

interface SettingsScreenProps {
  title: string;
  /** A quiet line under the title that says what the page is for. */
  subtitle?: string;
  /** The page's one primary action, at the top right. */
  action?: ReactNode;
  /** Use the full content width, for a side-by-side layout or preview. */
  wide?: boolean;
  /**
   * Whether the page has edits that aren't saved. Leaving the page (through the
   * settings nav or the sidebar) then asks first.
   */
  isDirty?: boolean;
  children?: ReactNode;
}

/**
 * Layout for every settings page: the app sidebar, then the settings nav, then the
 * page with its title, a line about it and its primary action at the top right.
 */
export function SettingsScreen({
  title,
  subtitle,
  action,
  wide = false,
  isDirty = false,
  children,
}: SettingsScreenProps) {
  const { pathname } = useLocation();
  const data = useOptionalPracticeData();
  const profileIssue = data ? profileProblem(data.profile) : null;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <nav
        aria-label="Settings sections"
        className="flex w-[220px] flex-none flex-col gap-0.5 border-r border-border px-3 py-6"
      >
        <p className="mb-2 px-2.5 text-xl leading-7 font-semibold">Settings</p>
        {SETTINGS_SECTIONS.map((section) => {
          const current = section.paths.includes(pathname);
          const flagged = section.to === "/settings/profile" && profileIssue !== null;
          return (
            <Link
              key={section.to}
              to={section.to}
              aria-current={current ? "page" : undefined}
              className={navItemClass}
            >
              {section.label}
              {flagged ? (
                <CircleExclamation
                  width={14}
                  height={14}
                  role="img"
                  aria-label="Needs attention"
                  className="flex-none text-danger"
                />
              ) : null}
            </Link>
          );
        })}
      </nav>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className={`flex w-full flex-col gap-6 px-8 py-6 ${wide ? "" : "max-w-[800px]"}`}>
          <div className="flex items-start justify-between gap-6">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-xl leading-7 font-semibold">{title}</h1>
              {subtitle ? <p className="text-sm text-muted">{subtitle}</p> : null}
            </div>
            {action ? <div className="flex flex-none items-center gap-2">{action}</div> : null}
          </div>
          {children}
        </div>
      </main>

      <UnsavedChangesGuard isDirty={isDirty} what={title.toLowerCase()} />
    </div>
  );
}

/**
 * While `isDirty`, leaving the page for another route asks first: Keep editing, or
 * Discard changes. `what` names what was edited ("practice profile"). `isDirty` can be a
 * function, read at the moment of leaving, so a page can leave right after saving.
 */
export function UnsavedChangesGuard({
  isDirty,
  what,
}: {
  isDirty: boolean | (() => boolean);
  what: string;
}) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname &&
      (typeof isDirty === "function" ? isDirty() : isDirty),
  );
  return (
    <AlertDialog.Backdrop
      isOpen={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.state === "blocked") blocker.reset();
      }}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Heading>Discard your changes?</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <p>Your edits to {what} haven&apos;t been saved.</p>
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <Button
              variant="secondary"
              className="h-11"
              autoFocus
              onPress={() => blocker.reset?.()}
            >
              Keep editing
            </Button>
            <Button variant="danger" className="h-11" onPress={() => blocker.proceed?.()}>
              Discard changes
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
