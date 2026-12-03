import { PRACTICE_PROFILES, personWords, resolvedPersonTerm, todoCounts } from "@kineo/shared";
import type { SyncStatusSummary } from "@kineo/shared";
import { useEffect, useMemo, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useOptionalPracticeData } from "../data/PracticeStoreProvider";
import { useSyncStatus } from "../data/syncStatus";
import {
  FundingIcon,
  HomeIcon,
  InvoicesIcon,
  PatientsIcon,
  ReadyToInvoiceIcon,
  SearchIcon,
  SettingsIcon,
  SyncIcon,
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
  "flex h-8 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted hover:bg-(--muted-fill) focus-visible:outline-2 focus-visible:outline-focus aria-[current=page]:bg-surface aria-[current=page]:text-foreground aria-[current=page]:hover:bg-surface";

/** What the sync line says. Without a report (offline demo, tests) it says only what's true. */
export function syncLabel(status: SyncStatusSummary | null): string {
  if (status === null) return "Stored on this device";
  if (status.uploadRefused) return "Changes not saved";
  if (!status.hasSynced) return status.connected ? "Syncing…" : "Stored on this device";
  return status.connected ? "Synced" : "Offline · stored on this device";
}

/** Colour of the sync line: quiet normally, amber offline, red when changes are refused. */
export function syncTone(status: SyncStatusSummary | null): "quiet" | "offline" | "refused" {
  if (status?.uploadRefused) return "refused";
  if (status?.hasSynced && !status.connected) return "offline";
  return "quiet";
}

const syncToneClass = {
  quiet: "text-muted",
  offline: "text-warning",
  refused: "text-danger",
} as const;

/**
 * The left sidebar on every screen: the practice, patient search (also Ctrl or Cmd+K),
 * the main places, then Settings and the sync line. Runs before the practice data has
 * loaded too, with plain defaults.
 */
export function Sidebar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const data = useOptionalPracticeData();
  const status = useSyncStatus();

  const settings = data?.settings;
  const personTerm = settings ? resolvedPersonTerm(settings) : "patient";
  const words = personWords(personTerm);
  const profileLabel = settings ? PRACTICE_PROFILES[settings.practiceType].label : "";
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
      <div className="flex items-center gap-2.5 px-1.5 pt-1.5 pb-2.5">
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
          {profileLabel ? (
            <span className="truncate text-xs leading-4 text-muted">{profileLabel}</span>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        onClick={search}
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-8 w-full items-center gap-2 rounded-md border border-border bg-surface px-2.5 text-left text-sm text-muted focus-visible:outline-2 focus-visible:outline-focus"
      >
        <SearchIcon />
        <span className="flex-1 truncate">Search {words.plural}</span>
        <span aria-hidden className="text-xs leading-4">
          ⌘K
        </span>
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
        <p
          data-sync-tone={syncTone(status)}
          className={`flex items-center gap-2 px-2.5 py-1.5 text-xs leading-4 ${syncToneClass[syncTone(status)]}`}
        >
          <span className={syncTone(status) === "quiet" ? "text-accent" : undefined}>
            <SyncIcon />
          </span>
          {syncLabel(status)}
        </p>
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
