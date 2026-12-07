import type { VisitItemDraft, VisitSections } from "@kineo/shared";
import {
  PracticeWriter,
  RowError,
  watchPendingInvoices,
  watchPracticeData,
  type PracticeData,
  type ProfileSettingsInput,
  type StructuredNote,
  type WatchableDatabase,
  type WritableDatabase,
  type WriteEnvironment,
} from "@kineo/data";

/** What the store needs from the local database (PowerSync's database has all of it). */
export type PracticeDatabase = WatchableDatabase &
  WritableDatabase & {
    /** Opens the database; safe to call again. */
    init(): Promise<void>;
  };

/**
 * Where the first read stands: `loading` until every table has been read, then
 * `ready` with the data (kept up to date), or `failed` if the database couldn't
 * be opened or read.
 */
export type PracticeState =
  { status: "loading" } | { status: "ready"; data: PracticeData } | { status: "failed" };

const LOADING: PracticeState = { status: "loading" };
const FAILED: PracticeState = { status: "failed" };

/**
 * The practice as the screens see it, backed by the phone's local database: reads
 * are watched (so every local write, and later sync, shows straight away) and
 * writes go through PracticeWriter's rules.
 */
export class PracticeStore {
  /** Makes changes, following the rules in `@kineo/shared`. */
  readonly writer: PracticeWriter;
  private state: PracticeState = LOADING;
  private readonly listeners = new Set<() => void>();
  private stopWatching: (() => void) | null = null;
  private stopWatchingPending: (() => void) | null = null;
  private pendingInvoices: ReadonlySet<string> = new Set();
  /** Whether a row couldn't be read and was left out; stays true for the session. */
  private rowsLeftOut = false;
  /** Counts starts, so a slow open from an earlier start can't change the state. */
  private run = 0;

  constructor(
    private readonly db: PracticeDatabase,
    private readonly env: WriteEnvironment,
  ) {
    this.writer = new PracticeWriter(db, env);
  }

  /** Opens the database and starts watching it. Call again to try again after a failure. */
  start(): void {
    this.stop();
    const run = this.run;
    this.setState(LOADING);
    this.stopWatching = watchPracticeData(
      this.db,
      this.env.ownerId,
      {
        onData: (data) => this.setState({ status: "ready", data }),
        onError: (error) => {
          // A row that couldn't be read is left out and the rest still arrives. A
          // failed query before anything has been shown means there's nothing to show.
          if (error instanceof RowError) {
            if (!this.rowsLeftOut) {
              this.rowsLeftOut = true;
              this.notify();
            }
            return;
          }
          if (this.state.status === "loading") this.setState(FAILED);
        },
      },
      this.env.now,
    );
    this.stopWatchingPending = watchPendingInvoices(this.db, (ids) => {
      this.pendingInvoices = ids;
      this.notify();
    });
    this.db.init().catch(() => {
      // Never the error's contents: they can hold patient details.
      if (run === this.run && this.state.status === "loading") this.setState(FAILED);
    });
  }

  stop(): void {
    this.run += 1;
    this.stopWatching?.();
    this.stopWatching = null;
    this.stopWatchingPending?.();
    this.stopWatchingPending = null;
  }

  /**
   * Whether an invoice hasn't reached the server yet. Until it has, the server may
   * still give it a different number, so it can't be sent or shared.
   */
  isInvoicePending = (invoiceId: string): boolean => this.pendingInvoices.has(invoiceId);

  /** Every invoice that hasn't reached the server yet; a new set each time that changes. */
  pendingInvoiceIds = (): ReadonlySet<string> => this.pendingInvoices;

  /** Whether some row couldn't be read this session, so it's missing from the screens. */
  hasRowsLeftOut = (): boolean => this.rowsLeftOut;

  /**
   * Finishes setting up a new practice: saves what kind of practice it is and how it
   * bills, marks it set up and adds the built-in note templates. The onboarding gate
   * closes by itself once the saved settings show.
   */
  completeOnboarding(input: ProfileSettingsInput) {
    return this.writer.completeOnboarding(input);
  }

  /**
   * Saves a note as a new visit on `visitDate` (YYYY-MM-DD; today when left out), with
   * its items. With `structured`, the note was written in a template's sections: they
   * are kept as written and the plain note is filled from them (`note` is ignored).
   */
  saveVisit(
    patientId: string,
    note: string,
    visitDate?: string,
    items?: readonly VisitItemDraft[],
    structured?: StructuredNote,
  ) {
    return this.writer.saveVisit(patientId, note, visitDate, items, structured);
  }

  /** Rewrites a visit's structured note (template and sections). Refused once paid. */
  saveVisitSections(visitId: string, templateId: string, sections: NonNullable<VisitSections>) {
    return this.writer.saveVisitSections(visitId, templateId, sections);
  }

  getState = (): PracticeState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private setState(next: PracticeState): void {
    if (next === this.state) return;
    this.state = next;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
