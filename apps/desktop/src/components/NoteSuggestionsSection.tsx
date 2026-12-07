import { ArrowDownToLine, CircleExclamation, CircleInfo, Cpu, Lock } from "@gravity-ui/icons";
import { AlertDialog, Button, Kbd, ProgressBar, Switch } from "@heroui/react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
  type SVGProps,
} from "react";
import { usePracticeData } from "../data/PracticeStoreProvider";
import { PendingButton } from "./PendingButton";
import { SETTINGS_CARD } from "./SettingsScreen";

/** The model's state, as the desktop app's `model_status` command and event give it. */
export type ModelStatus =
  | { state: "absent" }
  | { state: "downloading"; done: number; total: number }
  | { state: "paused"; done: number; total: number }
  | { state: "verifying" }
  | { state: "ready"; bytes: number }
  | {
      state: "failed";
      failure:
        { reason: "network" } | { reason: "noSpace"; needed: number } | { reason: "damaged" };
      done: number;
      total: number;
    };

/** Where this computer keeps the on/off choice. Device only, never synced; off by default. */
export const NOTE_SUGGESTIONS_STORAGE_KEY = "kineo.noteSuggestions";

const switchListeners = new Set<() => void>();

/** Whether the practitioner turned note suggestions on, on this computer. */
export function noteSuggestionsOn(): boolean {
  try {
    return window.localStorage.getItem(NOTE_SUGGESTIONS_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

export function setNoteSuggestionsOn(on: boolean): void {
  try {
    window.localStorage.setItem(NOTE_SUGGESTIONS_STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Storage can be unavailable; the switch then stays off.
  }
  for (const listener of switchListeners) listener();
}

/** The on/off choice, kept current. */
export function useNoteSuggestionsOn(): boolean {
  return useSyncExternalStore((listener) => {
    switchListeners.add(listener);
    return () => switchListeners.delete(listener);
  }, noteSuggestionsOn);
}

/** Bytes as the canvas shows them: decimal gigabytes, one decimal place. */
export function formatGb(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}

/** Below this the machine can't run the model. shortcut: 7.5 GiB, as "8 GB" machines report a little under 8 GiB. */
const MIN_MEMORY_BYTES = 7.5 * 1024 ** 3;

/**
 * "about 4 min left" from two progress samples, or null until there's enough to
 * go on (a few seconds and some bytes).
 */
export function timeLeft(
  start: { at: number; done: number },
  now: { at: number; done: number },
  total: number,
): string | null {
  const seconds = (now.at - start.at) / 1000;
  const bytes = now.done - start.done;
  if (seconds < 3 || bytes <= 0) return null;
  const remaining = ((total - now.done) / bytes) * seconds;
  if (remaining < 60) return "less than a minute left";
  return `about ${Math.ceil(remaining / 60)} min left`;
}

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

function Point({ icon: Glyph, title, children }: { icon: Icon; title: string; children: string }) {
  return (
    <div className="flex items-start gap-3">
      <Glyph width={20} height={20} aria-hidden className="flex-none text-muted" />
      <span>
        <strong className="font-medium">{title}</strong> {children}
      </span>
    </div>
  );
}

function ErrorLine({ children }: { children: string }) {
  return (
    <p role="alert" className="flex gap-2 text-danger">
      <CircleExclamation width={20} height={20} aria-hidden className="flex-none" />
      <span>{children}</span>
    </p>
  );
}

function Bar({ done, total, paused }: { done: number; total: number; paused?: boolean }) {
  return (
    <ProgressBar aria-label="Download progress" value={done} maxValue={total} size="sm">
      <ProgressBar.Track>
        <ProgressBar.Fill className={paused ? "bg-(--field-border)" : ""} />
      </ProgressBar.Track>
    </ProgressBar>
  );
}

const textButton = "h-11 px-1";

/**
 * Settings › Note suggestions: download the on-device model (with pause, resume and
 * cancel), then turn suggestions on or off for this computer, or remove the model.
 */
export function NoteSuggestionsSection() {
  const { visits } = usePracticeData();
  const on = useNoteSuggestionsOn();
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [memory, setMemory] = useState<number | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eta, setEta] = useState<string | null>(null);
  const sample = useRef<{ at: number; done: number } | null>(null);

  useEffect(() => {
    let live = true;
    // Outside the desktop app (a browser, a test) listen throws at once; that's a load failure.
    const stop = Promise.resolve().then(() =>
      listen<ModelStatus>("kineo://model-status", ({ payload }) => {
        if (live) setStatus(payload);
      }),
    );
    Promise.all([stop, invoke<ModelStatus>("model_status"), invoke<number>("model_machine_memory")])
      .then(([, current, bytes]) => {
        if (!live) return;
        setStatus((seen) => seen ?? current);
        setMemory(bytes);
      })
      .catch(() => {
        if (live) setLoadFailed(true);
      });
    return () => {
      live = false;
      void stop.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, []);

  // The time left comes from progress since this download (or resume) started.
  useEffect(() => {
    if (status?.state !== "downloading") {
      sample.current = null;
      setEta(null);
      return;
    }
    const now = { at: Date.now(), done: status.done };
    sample.current ??= now;
    setEta(timeLeft(sample.current, now, status.total));
  }, [status]);

  const run = async (command: string) => {
    setError(null);
    try {
      await invoke(command);
    } catch {
      setError("Something went wrong. Try again.");
    }
  };

  const download = async () => {
    setStarting(true);
    await run("model_download");
    setStarting(false);
  };

  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await invoke("model_remove");
      setNoteSuggestionsOn(false);
      setConfirmRemove(false);
    } catch (cause) {
      setError(typeof cause === "string" ? cause : "Couldn't remove the model. Try again.");
    } finally {
      setRemoving(false);
    }
  };

  const heading = (
    <h2 id="note-suggestions-title" className="text-base font-semibold">
      Suggest while you write
    </h2>
  );
  const card = (children: ReactNode) => (
    <section aria-labelledby="note-suggestions-title" className={SETTINGS_CARD}>
      {children}
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </section>
  );

  if (loadFailed) {
    return card(
      <>
        {heading}
        <ErrorLine>
          Couldn&apos;t check the suggestion model. Restart Kineō and try again.
        </ErrorLine>
      </>,
    );
  }
  if (status === null || memory === null) {
    return card(
      <>
        {heading}
        <div aria-hidden className="h-5 w-2/3 animate-pulse rounded-md bg-default" />
      </>,
    );
  }

  if (status.state === "absent" && memory < MIN_MEMORY_BYTES) {
    return card(
      <>
        {heading}
        <p className="text-muted">
          Suggestions need a computer with at least 8 GB of memory. This one has{" "}
          <span className="tabular-nums">{Math.round(memory / 1024 ** 3)} GB</span>, so they
          aren&apos;t available here. Everything else in Kineō works as usual.
        </p>
      </>,
    );
  }

  const cancelButton = (
    <Button
      variant="ghost"
      className={`${textButton} text-muted`}
      onPress={() => void run("model_cancel")}
    >
      Cancel download
    </Button>
  );

  switch (status.state) {
    case "absent":
      return card(
        <>
          {heading}
          <p>
            Kineō can suggest how to finish a sentence in your notes, based on how you&apos;ve
            written before. Press <Kbd>Tab</Kbd> to accept a suggestion, or just keep typing to
            ignore it.
          </p>
          <div className="flex flex-col gap-3">
            <Point icon={Lock} title="Stays on this computer.">
              Suggestions are made here, from your own notes. Your notes are never sent anywhere.
            </Point>
            <Point icon={ArrowDownToLine} title="One download of 3.1 GB.">
              It&apos;s the only thing this feature ever downloads. You can pause it, and remove it
              later to free the space.
            </Point>
            <Point icon={Cpu} title="Uses memory only while you write.">
              About 3.5 GB while a note is open, freed a few minutes after you stop.
            </Point>
            <Point icon={CircleInfo} title="Check before you accept.">
              Suggestions can be wrong. Nothing goes into your note unless you press Tab.
            </Point>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <PendingButton
              className="h-11"
              pending={starting}
              pendingLabel="Starting…"
              onPress={() => void download()}
            >
              Download model
            </PendingButton>
            <span className="text-sm text-muted">
              Turn suggestions on once it has downloaded. Needs 3.6 GB free space and 8 GB memory.
            </span>
          </div>
        </>,
      );

    case "downloading":
      return card(
        <>
          {heading}
          <Bar done={status.done} total={status.total} />
          <p className="tabular-nums">
            Downloading… {formatGb(status.done)} of {formatGb(status.total)}
            {eta ? ` · ${eta}` : ""}
          </p>
          <p className="text-sm text-muted">
            You can keep using Kineō, or quit. It carries on next time.
          </p>
          <div className="flex gap-4">
            <Button
              variant="ghost"
              className={`${textButton} text-accent-soft-foreground`}
              onPress={() => void run("model_pause")}
            >
              Pause
            </Button>
            {cancelButton}
          </div>
        </>,
      );

    case "paused":
      return card(
        <>
          {heading}
          <Bar done={status.done} total={status.total} paused />
          <p className="tabular-nums">
            Paused at {formatGb(status.done)} of {formatGb(status.total)}
          </p>
          <div className="flex items-center gap-4">
            <PendingButton
              className="h-11"
              pending={starting}
              pendingLabel="Resuming…"
              onPress={() => void download()}
            >
              Resume download
            </PendingButton>
            {cancelButton}
          </div>
        </>,
      );

    case "verifying":
      return card(
        <>
          {heading}
          <ProgressBar aria-label="Checking the download" isIndeterminate size="sm">
            <ProgressBar.Track>
              <ProgressBar.Fill />
            </ProgressBar.Track>
          </ProgressBar>
          <p>Checking the download… This takes a few seconds.</p>
        </>,
      );

    case "failed": {
      const { failure } = status;
      const message =
        failure.reason === "noSpace"
          ? `Not enough space on this computer. Free up ${formatGb(failure.needed)} more, then try again.`
          : failure.reason === "damaged"
            ? "The download was damaged, so it was deleted. Try again to download it fresh."
            : `The download stopped at ${formatGb(status.done)}. Check your connection, then try again. It picks up where it left off.`;
      return card(
        <>
          {heading}
          <ErrorLine>{message}</ErrorLine>
          <div className="flex items-center gap-4">
            <PendingButton
              className="h-11"
              pending={starting}
              pendingLabel="Starting…"
              onPress={() => void download()}
            >
              Try again
            </PendingButton>
            {failure.reason === "network" ? cancelButton : null}
          </div>
        </>,
      );
    }
  }

  // Ready: the on/off switch and Remove model.
  {
    const hasNotes = visits.some((visit) => visit.note.trim() !== "" || visit.sections !== null);
    return card(
      <>
        <Switch className="w-full" isSelected={on} onChange={setNoteSuggestionsOn}>
          <Switch.Content className="flex min-h-11 w-full flex-row items-center justify-between gap-4">
            <span id="note-suggestions-title" className="text-base font-semibold">
              Suggest while you write
            </span>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
          </Switch.Content>
        </Switch>
        {on ? (
          <>
            <p>
              {hasNotes
                ? "Suggestions appear as you write notes, based on how you've written before. Press Tab to accept one."
                : "Until you've saved some notes, suggestions come from your note templates and common physio shorthand. They'll get closer to how you write with each note you save."}
            </p>
            <p className="text-sm text-muted">
              Made on this computer. Your notes are never sent anywhere.
            </p>
          </>
        ) : (
          <p className="text-muted">
            The model is downloaded. Turn this on to get suggestions while you write. Turning it off
            keeps the model.
          </p>
        )}
        <div className="flex items-center justify-between gap-4 border-t border-separator pt-3">
          <span className="text-sm text-muted tabular-nums">
            Model · {formatGb(status.bytes)} on this computer
          </span>
          <Button
            variant="ghost"
            className={`${textButton} text-danger`}
            onPress={() => setConfirmRemove(true)}
          >
            Remove model
          </Button>
        </div>
        <AlertDialog.Backdrop isOpen={confirmRemove} onOpenChange={setConfirmRemove}>
          <AlertDialog.Container>
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Heading>Remove the suggestion model?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p>
                  This frees <span className="tabular-nums">{formatGb(status.bytes)}</span> and
                  turns suggestions off. Your notes aren&apos;t affected. You can download it again
                  later.
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button
                  variant="secondary"
                  className="h-11"
                  autoFocus
                  onPress={() => setConfirmRemove(false)}
                >
                  Keep it
                </Button>
                <PendingButton
                  variant="danger"
                  className="h-11"
                  pending={removing}
                  pendingLabel="Removing…"
                  onPress={() => void remove()}
                >
                  Remove model
                </PendingButton>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </>,
    );
  }
}
