import { personWords, resolvedPersonTerm, syncDot, syncDotLabel, todoCounts } from "@kineo/shared";
import type { SyncDot } from "@kineo/shared";
import { useEffect, useMemo, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useOptionalPracticeData } from "../data/PracticeStoreProvider";
import { usePendingChanges, useSyncStatus } from "../data/syncStatus";
import {
  FundingIcon,
  HomeIcon,
  InvoicesIcon,
  PatientsIcon,
  ReadyToInvoiceIcon,
  SearchIcon,
  SettingsIcon,
} from "./icons";
import { requestPatientSearchFocus } from "./searchFocus";

interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  current: boolean;
  /** A count shown in a pill at the right; left out when there's nothing to count. */
  count?: number;
}

const itemClass =
  "flex h-8 items-center gap-2 rounded-md px-2 text-sm text-muted hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:outline-focus aria-[current=page]:bg-surface aria-[current=page]:text-foreground aria-[current=page]:hover:bg-surface";

/** The dot's colour: quiet while syncing, amber offline, red when changes are refused. */
const syncDotClass: Record<SyncDot, string> = {
  pending: "bg-muted",
  offline: "bg-warning",
  refused: "bg-danger",
};

/**
 * The left sidebar on every screen: the practice, patient search (also Ctrl or Cmd+K),
 * the main places, then Settings. A quiet dot by the practice name shows while changes
 * haven't synced or the computer is offline, and is gone once everything has synced.
 * Runs before the practice data has loaded too, with plain defaults.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const data = useOptionalPracticeData();
  const dot = syncDot(useSyncStatus(), usePendingChanges());

  const settings = data?.settings;
  const personTerm = settings ? resolvedPersonTerm(settings) : "patient";
  const words = personWords(personTerm);
  const practiceName = data
    ? data.profile.clinicName.value.trim() || data.profile.fullName.value.trim()
    : "";
  const initial = (practiceName || "K").charAt(0).toUpperCase();
  const readyVisits = useMemo(
    () => (data ? todoCounts(data.visits, data.invoices).readyVisits : 0),
    [data],
  );

  function search() {
    if (pathname !== "/") void navigate("/");
    requestPatientSearchFocus();
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        // Never take the shortcut while someone is typing: leaving the screen would drop
        // unsaved text.
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select") !== null)
        ) {
          return;
        }
        event.preventDefault();
        search();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const inFunding = pathname.startsWith("/settings/funding-types");
  const items: NavItem[] = [
    { label: "Home", to: "/", icon: <HomeIcon />, current: pathname === "/" },
    {
      label: words.Plural,
      to: "/patients",
      icon: <PatientsIcon />,
      current: pathname === "/patients" || pathname.startsWith("/patients/"),
    },
    {
      label: "Invoices",
      to: "/invoices",
      icon: <InvoicesIcon />,
      current: pathname === "/invoices" || pathname.startsWith("/invoices/"),
    },
    {
      label: "Ready to invoice",
      to: "/ready-to-invoice",
      icon: <ReadyToInvoiceIcon />,
      current: pathname === "/ready-to-invoice",
      count: readyVisits,
    },
    { label: "Funding", to: "/settings/funding-types", icon: <FundingIcon />, current: inFunding },
  ];
  const settingsCurrent =
    (pathname === "/settings" || pathname.startsWith("/settings/")) && !inFunding;

  return (
    <aside
      aria-label="Sidebar"
      className="sticky top-0 flex h-screen w-60 flex-none flex-col gap-1 border-r border-border bg-(--sidebar) p-3"
    >
      <div className="flex items-center gap-2 px-2 pt-1 pb-2">
        <span
          aria-hidden
          className="flex size-7 flex-none items-center justify-center rounded-md bg-accent text-sm font-medium text-accent-foreground"
        >
          {initial}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm leading-5 font-medium text-foreground">
            {practiceName || "Your practice"}
          </span>
        </div>
        {dot ? (
          <span
            role="img"
            aria-label={syncDotLabel(dot, "computer")}
            title={syncDotLabel(dot, "computer")}
            data-sync-dot={dot}
            className={`size-2 flex-none rounded-full ${syncDotClass[dot]}`}
          />
        ) : null}
      </div>

      <button
        type="button"
        onClick={search}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-8 w-full items-center gap-2 rounded-md border border-border bg-surface px-2 text-left text-sm text-muted focus-visible:outline-2 focus-visible:outline-focus"
      >
        <SearchIcon />
        <span className="flex-1 truncate">Search {words.plural}</span>
        <kbd
          aria-hidden
          className="rounded border border-border bg-default px-1 font-sans text-[11px] leading-4"
        >
          ⌘K
        </kbd>
      </button>

      <nav aria-label="Main" className="mt-3 flex flex-col gap-1">
        {items.map((item) => (
          <NavLink key={item.label} item={item} />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        <NavLink
          item={{
            label: "Settings",
            to: "/settings",
            icon: <SettingsIcon />,
            current: settingsCurrent,
          }}
        />
      </div>
    </aside>
  );
}

function NavLink({ item }: { item: NavItem }) {
  const navigate = useNavigate();
  return (
    <a
      href={item.to}
      aria-current={item.current ? "page" : undefined}
      onClick={(event) => {
        event.preventDefault();
        void navigate(item.to);
      }}
      className={itemClass}
    >
      <span className={item.current ? "text-accent" : undefined}>{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.count ? (
        <span className="rounded-full bg-(--muted-fill) px-1.5 text-xs leading-4 text-muted tabular-nums">
          {item.count}
        </span>
      ) : null}
    </a>
  );
}
