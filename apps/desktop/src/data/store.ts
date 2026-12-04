import {
  BUILT_IN_TEMPLATES,
  followPracticeFields,
  FundingRuleError,
  InvoiceRuleError,
  NoteRuleError,
  addToNote,
  addVisitToInvoice,
  assertVisitDeletable,
  assertVisitItemsEditable,
  assertVisitRedatable,
  billToFor,
  billingMonthFor,
  buildInvoiceNumber,
  daysInResidence,
  monthlyLine,
  highestInvoiceNumber,
  invoicePatientDetails,
  normalisePatientDetails,
  patientDetailsErrors,
  invoiceNumberStartProblem,
  billToProblems,
  dayInputValue,
  defaultBillTo,
  fundingTypeErrors,
  fundingTypeSchema,
  fundingTypeUsage,
  invoiceLocks,
  isFundingActive,
  lineFromPriceItem,
  linesFromVisitItems,
  linesLeavingWithVisit,
  linesLosingDate,
  linesToAutoDate,
  markCancelled,
  markPaid,
  markSent,
  multiplyCents,
  nextInvoiceNumber,
  patientFundingErrors,
  patientFundingSchema,
  patientSchema,
  practiceSettingsSchema,
  priceItemSchema,
  invoiceStyleSchema,
  noteTemplateSchema,
  profileErrors,
  refreshDraftBillTo,
  removeVisitFromInvoice,
  replaceNote,
  resolvedBillTo,
  sectionsToNoteText,
  serviceDatesForNewLine,
  undoPaid,
  visitItemSchema,
  visitDateProblem,
  visitSectionsSchema,
  type FundingType,
  type FundingTypeDraft,
  type Invoice,
  type InvoiceBillTo,
  type InvoiceStyle,
  type AccentColor,
  type HeaderLayout,
  type InvoiceFont,
  type LineItem,
  type NoteTemplate,
  type Patient,
  type PatientDetailsInput,
  type ProfileDetails,
  profileDetailsSchema,
  type PatientFunding,
  type PracticeSettings,
  type PriceItem,
  type Profile,
  type ProfileFields,
  type Visit,
  type VisitItem,
  type VisitItemDraft,
  type VisitSections,
} from "@kineo/shared";
import { createDemoPractice } from "@kineo/data/demo";
import type {
  NoteTemplateInput,
  ProfileSettingsInput,
  RemovedVisit,
  StructuredNote,
} from "@kineo/data";
import type { SettingsInput } from "./practiceStore";

/**
 * In-memory demo store for the desktop screens until `packages/data` connects the
 * local database. Every change goes through the rules in `@kineo/shared`; a refused
 * change throws its rule error (with a message safe to show) and leaves the state
 * as it was. State is replaced, never mutated, so React sees every change.
 */

export interface DemoState {
  patients: Patient[];
  visits: Visit[];
  visitItems: VisitItem[];
  invoices: Invoice[];
  lineItems: LineItem[];
  priceItems: PriceItem[];
  profile: Profile;
  settings: PracticeSettings;
  invoiceStyle: InvoiceStyle;
  fundingTypes: FundingType[];
  patientFundings: PatientFunding[];
  noteTemplates: NoteTemplate[];
}

/** Things the store needs from outside, so tests can fix them. */
export interface StoreEnvironment {
  /** Current time as an ISO timestamp. */
  now: () => string;
  /** Today's date, YYYY-MM-DD, in the practitioner's time zone. */
  today: () => string;
  newId: () => string;
}

export function createDemoState(): DemoState {
  return createDemoPractice();
}

const pad = (n: number) => n.toString().padStart(2, "0");

function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const browserEnvironment: StoreEnvironment = {
  now: () => new Date().toISOString(),
  today: () => localDate(new Date()),
  newId: () => crypto.randomUUID(),
};

/** A change the store couldn't make, such as a record that's gone. The message is safe to show. */
export class StoreError extends Error {
  override name = "StoreError";
}

/** The template if it fits the shared schema; otherwise the first problem, safe to show. */
function checkedNoteTemplate(candidate: NoteTemplate): NoteTemplate {
  const result = noteTemplateSchema.safeParse(candidate);
  if (!result.success) {
    throw new StoreError(result.error.issues[0]?.message ?? "Check this template.");
  }
  return result.data;
}

/** Templates in list order, as the local database reads them. */
function inListOrder(templates: readonly NoteTemplate[]): NoteTemplate[] {
  return templates.toSorted(
    (a, b) =>
      a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

function replaceById<T extends { id: string }>(items: readonly T[], next: T): T[] {
  return items.map((item) => (item.id === next.id ? next : item));
}

/** The funding type if it fits the shared schema; otherwise the first problem, safe to show. */
function checkedFundingType(candidate: FundingType): FundingType {
  const result = fundingTypeSchema.safeParse(candidate);
  if (!result.success) {
    throw new FundingRuleError(result.error.issues[0]?.message ?? "Check this funding type.");
  }
  return result.data;
}

export class DemoStore {
  private state: DemoState;
  private readonly listeners = new Set<() => void>();

  constructor(
    initial: DemoState = createDemoState(),
    private readonly env: StoreEnvironment = browserEnvironment,
  ) {
    this.state = initial;
  }

  getState = (): DemoState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private commit(next: DemoState): void {
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  // Lookups -------------------------------------------------------------------

  private patient(id: string): Patient {
    const found = this.state.patients.find((patient) => patient.id === id);
    if (!found) throw new StoreError("That patient no longer exists.");
    return found;
  }

  private visit(id: string): Visit {
    const found = this.state.visits.find((visit) => visit.id === id);
    if (!found) throw new StoreError("That visit no longer exists.");
    return found;
  }

  private invoice(id: string): Invoice {
    const found = this.state.invoices.find((invoice) => invoice.id === id);
    if (!found) throw new StoreError("That invoice no longer exists.");
    return found;
  }

  private draftInvoice(id: string): Invoice {
    const invoice = this.invoice(id);
    if (invoiceLocks(invoice.status).lineItems) {
      throw new InvoiceRuleError("This invoice has been sent and can't be changed.");
    }
    return invoice;
  }

  private fundingType(id: string): FundingType {
    const found = this.state.fundingTypes.find((type) => type.id === id);
    if (!found) throw new StoreError("That funding type no longer exists.");
    return found;
  }

  private patientFunding(id: string): PatientFunding {
    const found = this.state.patientFundings.find((funding) => funding.id === id);
    if (!found) throw new StoreError("That funding no longer exists.");
    return found;
  }

  /** The invoice's Bill to; an invoice with none (or a blank self-pay name) bills its patient. */
  private billToOf(invoice: Invoice): InvoiceBillTo {
    const patient = this.state.patients.find((candidate) => candidate.id === invoice.patientId);
    return resolvedBillTo(invoice, patient ?? null);
  }

  private invoiceLines(invoiceId: string): LineItem[] {
    return this.state.lineItems
      .filter((line) => line.invoiceId === invoiceId)
      .toSorted((a, b) => a.position - b.position);
  }

  /** The dates of the visits on an invoice, oldest first. */
  private visitDates(invoiceId: string): string[] {
    return this.state.visits
      .filter((visit) => visit.invoiceId === invoiceId)
      .map((visit) => visit.visitDate)
      .toSorted();
  }

  /** Brings the Bill to of each draft invoice billed through this funding up to date. */
  private refreshDrafts(
    invoices: readonly Invoice[],
    type: FundingType,
    funding: PatientFunding,
  ): Invoice[] {
    const now = this.env.now();
    return invoices.map((invoice) => {
      if (
        invoice.status !== "draft" ||
        invoice.billTo?.kind !== "funding" ||
        invoice.billTo.patientFundingId !== funding.id
      ) {
        return invoice;
      }
      return {
        ...invoice,
        billTo: refreshDraftBillTo(invoice.billTo, type, funding),
        updatedAt: now,
      };
    });
  }

  /** The values to store: this type's details only, trimmed. Throws the first problem found. */
  private checkedFundingValues(
    type: FundingType,
    input: {
      detailValues: Record<string, string>;
      periodStart: string | null;
      periodEnd: string | null;
    },
  ): Record<string, string> {
    const detailValues: Record<string, string> = {};
    for (const detail of type.details) {
      detailValues[detail.id] = (input.detailValues[detail.id] ?? "").trim();
    }
    const [firstError] = patientFundingErrors({
      type,
      detailValues,
      periodStart: dayInputValue(input.periodStart),
      periodEnd: dayInputValue(input.periodEnd),
    });
    if (firstError) throw new FundingRuleError(firstError.message);
    return detailValues;
  }

  private invoiceStatusOf(visit: Visit) {
    return visit.invoiceId === null ? null : this.invoice(visit.invoiceId).status;
  }

  private touch(invoice: Invoice): Invoice {
    return { ...invoice, updatedAt: this.env.now() };
  }

  // Patients and notes --------------------------------------------------------

  /**
   * Adds a patient. The name, email and phone are required, and a child needs a
   * parent's name (the same rules as `PracticeWriter.addPatient`).
   */
  addPatient(
    input: PatientDetailsInput & { reasonForVisit: string; profileDetails?: ProfileDetails },
  ): Patient {
    const normalised = normalisePatientDetails(input);
    const profileDetails = this.checkedProfileDetails(input.profileDetails);
    // As on the server: email and phone are needed only while those fields are shown.
    const required = this.state.settings.patientFieldGroups?.includes("contact") ?? true;
    const [problem] = Object.values(patientDetailsErrors(normalised, { required }));
    if (problem !== undefined) throw new StoreError(problem);
    const now = this.env.now();
    const reason = input.reasonForVisit.trim();
    const patient = patientSchema.parse({
      id: this.env.newId(),
      ownerId: this.state.profile.ownerId,
      ...normalised,
      reasonForVisit: reason === "" ? null : reason,
      detailsRequired: required,
      profileDetails,
      createdAt: now,
      updatedAt: now,
    });
    this.commit({ ...this.state, patients: [...this.state.patients, patient] });
    return patient;
  }

  private checkedProfileDetails(details: ProfileDetails | undefined): ProfileDetails {
    const result = profileDetailsSchema.safeParse(details ?? {});
    if (!result.success) {
      throw new StoreError(result.error.issues[0]?.message ?? "Check the details for this person.");
    }
    return result.data;
  }

  /**
   * Corrects a patient's details. Fields left out keep their saved values. Draft
   * invoices billed to the patient themselves take the new name, and every draft
   * takes the new shown details; sent ones keep theirs. Patients added before
   * email and phone were needed can leave them blank.
   */
  updatePatient(
    patientId: string,
    input: Partial<PatientDetailsInput> & {
      fullName: string;
      reasonForVisit: string;
      profileDetails?: ProfileDetails;
    },
  ): Patient {
    const current = this.patient(patientId);
    const profileDetails =
      input.profileDetails === undefined
        ? current.profileDetails
        : this.checkedProfileDetails(input.profileDetails);
    const normalised = normalisePatientDetails({
      fullName: input.fullName,
      isChild: input.isChild ?? current.isChild,
      parentNames: input.parentNames ?? current.parentNames,
      parentNamesOnInvoice: input.parentNamesOnInvoice ?? current.parentNamesOnInvoice,
      email: input.email ?? current.email,
      emailOnInvoice: input.emailOnInvoice ?? current.emailOnInvoice,
      phone: input.phone ?? current.phone,
      phoneOnInvoice: input.phoneOnInvoice ?? current.phoneOnInvoice,
      customDetails: input.customDetails ?? current.customDetails,
    });
    const [problem] = Object.values(
      patientDetailsErrors(normalised, { required: current.detailsRequired }),
    );
    if (problem !== undefined) throw new StoreError(problem);
    const reason = input.reasonForVisit.trim();
    const now = this.env.now();
    const patient = patientSchema.parse({
      ...current,
      ...normalised,
      reasonForVisit: reason === "" ? null : reason,
      profileDetails,
      updatedAt: now,
    });
    const shownDetails = invoicePatientDetails(patient);
    const invoices = this.state.invoices.map((invoice) => {
      if (invoice.patientId !== patient.id || invoice.status !== "draft") return invoice;
      const renamed =
        (invoice.billTo === undefined || invoice.billTo.kind === "patient") &&
        invoice.billTo?.name !== patient.fullName;
      return {
        ...invoice,
        ...(renamed
          ? {
              billTo: {
                kind: "patient" as const,
                name: patient.fullName,
                address: invoice.billTo?.address ?? "",
              },
            }
          : {}),
        patientDetails: shownDetails,
        updatedAt: now,
      };
    });
    this.commit({
      ...this.state,
      patients: replaceById(this.state.patients, patient),
      invoices,
    });
    return patient;
  }

  /**
   * Saves a note as a new visit today, with its items. Empty notes are refused. With
   * `structured`, the sections are stored and the plain note is built from them.
   */
  saveVisit(
    patientId: string,
    note: string,
    visitDate?: string,
    items: readonly VisitItemDraft[] = [],
    structured?: StructuredNote,
  ): Visit {
    const patient = this.patient(patientId);
    const written = structured ? this.structuredNote(structured) : null;
    const text = written ? written.text : note.trim();
    if (text === "") {
      throw new NoteRuleError("Write a note before saving the visit.");
    }
    const date = visitDate ?? this.env.today();
    const dateProblem = visitDateProblem(date, this.env.today());
    if (dateProblem) throw new NoteRuleError(dateProblem);
    const now = this.env.now();
    const visit: Visit = {
      id: this.env.newId(),
      ownerId: patient.ownerId,
      patientId: patient.id,
      visitDate: date,
      note: text,
      noteEditedAt: now,
      invoiceId: null,
      templateId: written ? written.templateId : null,
      sections: written ? written.sections : null,
      createdAt: now,
      updatedAt: now,
    };
    const visitItems = this.buildVisitItems(visit.id, items, now);
    this.commit({
      ...this.state,
      visits: [...this.state.visits, visit],
      visitItems: [...this.state.visitItems, ...visitItems],
    });
    return visit;
  }

  /** Checks a structured note against the practitioner's template; returns the plain text too. */
  private structuredNote(structured: StructuredNote): {
    templateId: string;
    sections: NonNullable<VisitSections>;
    text: string;
  } {
    const template = this.state.noteTemplates.find(
      (candidate) => candidate.id === structured.templateId,
    );
    if (!template) throw new StoreError("That note template no longer exists.");
    const parsed = visitSectionsSchema.safeParse(structured.sections);
    if (!parsed.success || parsed.data === null) {
      throw new NoteRuleError("Check the sections of this note.");
    }
    const ids = new Set(template.sections.map((section) => section.id));
    if (Object.keys(parsed.data).some((key) => !ids.has(key))) {
      throw new NoteRuleError("Those sections don't belong to this template.");
    }
    return {
      templateId: template.id,
      sections: parsed.data,
      text: sectionsToNoteText(parsed.data, template),
    };
  }

  private buildVisitItems(
    visitId: string,
    items: readonly VisitItemDraft[],
    now: string,
  ): VisitItem[] {
    return items.map((item, position) => {
      const parsed = visitItemSchema.safeParse({
        id: this.env.newId(),
        ownerId: this.state.profile.ownerId,
        visitId,
        ...item,
        position,
        createdAt: now,
      });
      if (!parsed.success) {
        const field = parsed.error.issues[0]?.path[0];
        throw new NoteRuleError(
          field === "quantity"
            ? "Quantity must be a whole number of at least 1."
            : "Check the items on this visit.",
        );
      }
      return parsed.data;
    });
  }

  /** Replaces a visit's items. Only while the visit isn't on an invoice. */
  setVisitItems(visitId: string, items: readonly VisitItemDraft[]): VisitItem[] {
    const visit = this.visit(visitId);
    assertVisitItemsEditable(visit);
    const now = this.env.now();
    const next = this.buildVisitItems(visit.id, items, now);
    this.commit({
      ...this.state,
      visits: replaceById(this.state.visits, { ...visit, updatedAt: now }),
      visitItems: [...this.state.visitItems.filter((item) => item.visitId !== visit.id), ...next],
    });
    return next;
  }

  /** Moves a visit to another day: only while it isn't on an invoice, never after today. */
  setVisitDate(visitId: string, visitDate: string): Visit {
    const visit = this.visit(visitId);
    assertVisitRedatable(visit, visitDate, this.env.today());
    const next = { ...visit, visitDate, updatedAt: this.env.now() };
    this.commit({ ...this.state, visits: replaceById(this.state.visits, next) });
    return next;
  }

  /** Deletes a visit that isn't on an invoice; returns it for `restoreVisit` (Undo). */
  deleteVisit(visitId: string): RemovedVisit {
    const visit = this.visit(visitId);
    assertVisitDeletable(visit);
    const items = this.state.visitItems.filter((item) => item.visitId === visit.id);
    this.commit({
      ...this.state,
      visits: this.state.visits.filter((candidate) => candidate.id !== visit.id),
      visitItems: this.state.visitItems.filter((item) => item.visitId !== visit.id),
    });
    return { ...visit, items };
  }

  /** Undo for `deleteVisit`: the same visit again, as it was. */
  restoreVisit(removed: Visit | RemovedVisit): Visit {
    const { items = [], ...visit }: Visit & { items?: VisitItem[] } = removed;
    if (this.state.visits.some((candidate) => candidate.id === visit.id)) return visit;
    this.patient(visit.patientId);
    const restored: Visit = { ...visit, invoiceId: null };
    this.commit({
      ...this.state,
      visits: [...this.state.visits, restored],
      visitItems: [...this.state.visitItems, ...items],
    });
    return restored;
  }

  /**
   * Rewrites a visit's structured note: template and sections, with the plain note
   * rebuilt from them. Refused once the invoice is paid, like every note edit.
   */
  saveVisitSections(
    visitId: string,
    templateId: string,
    sections: NonNullable<VisitSections>,
  ): Visit {
    const visit = this.visit(visitId);
    const written = this.structuredNote({ templateId, sections });
    const next: Visit = {
      ...replaceNote(visit, written.text, this.invoiceStatusOf(visit), this.env.now()),
      templateId: written.templateId,
      sections: written.sections,
    };
    this.commit({ ...this.state, visits: replaceById(this.state.visits, next) });
    return next;
  }

  addToNote(visitId: string, text: string): Visit {
    const visit = this.visit(visitId);
    const next = {
      ...addToNote(visit, text, this.invoiceStatusOf(visit), this.env.now()),
      templateId: null,
      sections: null,
    };
    this.commit({ ...this.state, visits: replaceById(this.state.visits, next) });
    return next;
  }

  replaceNote(visitId: string, text: string): Visit {
    const visit = this.visit(visitId);
    const next = {
      ...replaceNote(visit, text, this.invoiceStatusOf(visit), this.env.now()),
      templateId: null,
      sections: null,
    };
    this.commit({ ...this.state, visits: replaceById(this.state.visits, next) });
    return next;
  }

  // Invoices ------------------------------------------------------------------

  /**
   * Creates a draft invoice for a patient with the given visits on it. Tax starts off.
   * A patient who already has a draft gets the visits added to their newest one instead.
   */
  createInvoice(patientId: string, visitIds: readonly string[]): Invoice {
    const patient = this.patient(patientId);
    if (visitIds.length === 0) {
      throw new InvoiceRuleError("Choose at least one visit to invoice.");
    }
    // A patient with a draft already gets the visits added to it (the newest one).
    const draft = this.state.invoices
      .filter((candidate) => candidate.patientId === patient.id && candidate.status === "draft")
      .reduce<Invoice | null>(
        (newest, candidate) => (newest && newest.number > candidate.number ? newest : candidate),
        null,
      );
    if (draft) {
      const before = this.state;
      try {
        for (const id of visitIds) this.setVisitOnInvoice(draft.id, id, true);
      } catch (error) {
        // All the visits or none, as in one transaction.
        this.commit(before);
        throw error;
      }
      return this.invoice(draft.id);
    }
    const now = this.env.now();
    const invoice: Invoice = {
      id: this.env.newId(),
      ownerId: patient.ownerId,
      patientId: patient.id,
      number: nextInvoiceNumber(this.state.invoices, this.state.settings.invoiceNumberStart),
      displayNumber: null,
      status: "draft",
      taxEnabled: false,
      taxRateBasisPoints: this.state.settings.defaultTaxRateBasisPoints,
      sentAt: null,
      paidAt: null,
      cancelledAt: null,
      cancelledVisitDates: null,
      billTo: defaultBillTo({
        patient,
        fundings: this.state.patientFundings,
        types: this.state.fundingTypes,
        today: this.env.today(),
      }),
      patientDetails: invoicePatientDetails(patient),
      createdAt: now,
      updatedAt: now,
    };
    let visits = this.state.visits;
    for (const id of visitIds) {
      const visit = visits.find((candidate) => candidate.id === id);
      if (!visit) throw new StoreError("That visit no longer exists.");
      visits = replaceById(visits, addVisitToInvoice(visit, invoice, now));
    }
    const lines = linesFromVisitItems({
      visits: visitIds.map((id) => this.visit(id)),
      items: this.state.visitItems,
      funded: invoice.billTo?.kind === "funding",
      firstPosition: 0,
    }).map((line): LineItem => ({
      ...line,
      id: this.env.newId(),
      ownerId: invoice.ownerId,
      invoiceId: invoice.id,
    }));
    this.commit({
      ...this.state,
      invoices: [...this.state.invoices, invoice],
      visits,
      lineItems: [...this.state.lineItems, ...lines],
    });
    return invoice;
  }

  /**
   * Care homes: adds last month's charge to a draft invoice for each person with a monthly
   * rate, if the practice invoices monthly and today has reached its draft day. Same rules as
   * the local database: the rate is prorated for the days they stayed (none, no line); the line
   * goes on their newest draft (or a new one) marked with its month, anyone whose invoice (not
   * cancelled) already has a line for that month is skipped, and a funded invoice dates the
   * line with the last day of the stay in the month. Nothing is sent. Returns the invoices it
   * added a line to.
   */
  runMonthlyInvoices(): Invoice[] {
    const { settings } = this.state;
    if (settings.invoiceFrequency !== "monthly") return [];
    const month = billingMonthFor(this.env.today(), settings.draftDay);
    if (!month) return [];
    const billingMonth = `${month.year}-${pad(month.month)}`;
    const touched: string[] = [];
    // Same order as the writer's `ORDER BY full_name COLLATE NOCASE, id`: SQLite's NOCASE
    // folds only ASCII letters, then compares by code unit.
    const nocase = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
    const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    const people = this.state.patients.toSorted(
      (a, b) => byCodeUnit(nocase(a.fullName), nocase(b.fullName)) || byCodeUnit(a.id, b.id),
    );
    for (const patient of people) {
      const rateCents = patient.profileDetails.monthlyRateCents;
      if (rateCents === undefined || rateCents === 0) continue;
      const stay = {
        admittedOn: patient.profileDetails.admittedOn,
        dischargedOn: patient.profileDetails.dischargedOn,
      };
      if (daysInResidence(stay, month) === 0) continue;
      const line = monthlyLine({
        rateCents,
        label: patient.profileDetails.monthlyRateLabel,
        details: stay,
        month,
      });
      if (!line) continue;
      const billed = this.state.invoices
        .filter((invoice) => invoice.patientId === patient.id && invoice.status !== "cancelled")
        .some((invoice) =>
          this.state.lineItems.some(
            (item) => item.invoiceId === invoice.id && item.billingMonth === billingMonth,
          ),
        );
      if (billed) continue;
      const draft = this.state.invoices
        .filter((invoice) => invoice.patientId === patient.id && invoice.status === "draft")
        .reduce<Invoice | null>(
          (newest, invoice) => (newest && newest.number > invoice.number ? newest : invoice),
          null,
        );
      let invoice = draft;
      if (!invoice) {
        const now = this.env.now();
        invoice = {
          id: this.env.newId(),
          ownerId: patient.ownerId,
          patientId: patient.id,
          number: nextInvoiceNumber(this.state.invoices, this.state.settings.invoiceNumberStart),
          displayNumber: null,
          status: "draft",
          taxEnabled: false,
          taxRateBasisPoints: settings.defaultTaxRateBasisPoints,
          sentAt: null,
          paidAt: null,
          cancelledAt: null,
          cancelledVisitDates: null,
          billTo: defaultBillTo({
            patient,
            fundings: this.state.patientFundings,
            types: this.state.fundingTypes,
            today: this.env.today(),
          }),
          patientDetails: invoicePatientDetails(patient),
          createdAt: now,
          updatedAt: now,
        };
        this.commit({ ...this.state, invoices: [...this.state.invoices, invoice] });
      }
      const funded = this.billToOf(invoice).kind === "funding";
      const lastDay =
        stay.dischargedOn !== undefined && stay.dischargedOn < month.end
          ? stay.dischargedOn
          : month.end;
      const added: LineItem = {
        id: this.env.newId(),
        ownerId: invoice.ownerId,
        invoiceId: invoice.id,
        priceItemId: null,
        name: line.name,
        unitPriceCents: line.unitPriceCents,
        quantity: line.quantity,
        position: this.invoiceLines(invoice.id).length,
        serviceDate: funded ? lastDay : null,
        visitId: null,
        billingMonth,
      };
      this.commit({
        ...this.state,
        lineItems: [...this.state.lineItems, added],
        invoices: replaceById(this.state.invoices, this.touch(invoice)),
      });
      touched.push(invoice.id);
    }
    return touched.map((id) => this.invoice(id));
  }

  /**
   * Deletes a draft invoice: its visits go back to Ready to invoice, its lines go, and the
   * starting number is raised to its number + 1 (only if it was the highest) so it's never reused.
   */
  deleteDraftInvoice(invoiceId: string): void {
    const invoice = this.invoice(invoiceId);
    if (invoice.status !== "draft") {
      throw new InvoiceRuleError("Only a draft invoice can be deleted.");
    }
    const now = this.env.now();
    const settings = this.state.settings;
    const others = this.state.invoices.filter((candidate) => candidate.id !== invoice.id);
    const isHighest = others.every((candidate) => candidate.number < invoice.number);
    this.commit({
      ...this.state,
      invoices: this.state.invoices.filter((candidate) => candidate.id !== invoice.id),
      lineItems: this.state.lineItems.filter((line) => line.invoiceId !== invoice.id),
      visits: this.state.visits.map((visit) =>
        visit.invoiceId === invoice.id ? { ...visit, invoiceId: null, updatedAt: now } : visit,
      ),
      settings:
        isHighest && invoice.number + 1 > settings.invoiceNumberStart
          ? { ...settings, invoiceNumberStart: invoice.number + 1, updatedAt: now }
          : settings,
    });
  }

  /** Puts a visit on, or takes it off, a draft invoice. */
  setVisitOnInvoice(invoiceId: string, visitId: string, included: boolean): void {
    const invoice = this.invoice(invoiceId);
    const visit = this.visit(visitId);
    const now = this.env.now();
    const next = included
      ? addVisitToInvoice(visit, invoice, now)
      : removeVisitFromInvoice(visit, invoice, now);
    let lineItems = this.state.lineItems;
    if (included) {
      const own = this.invoiceLines(invoice.id);
      const added = linesFromVisitItems({
        visits: [visit],
        items: this.state.visitItems,
        funded: this.billToOf(invoice).kind === "funding",
        firstPosition: own.length,
      }).map((line): LineItem => ({
        ...line,
        id: this.env.newId(),
        ownerId: invoice.ownerId,
        invoiceId: invoice.id,
      }));
      lineItems = [...lineItems, ...added];
    } else {
      // Only the lines that came from this visit go; lines added on the invoice stay.
      const own = this.invoiceLines(invoice.id);
      const leaving = linesLeavingWithVisit(own, visit.id);
      const kept = own.filter((line) => !leaving.includes(line.id));
      const positions = new Map(kept.map((line, index) => [line.id, index]));
      lineItems = lineItems
        .filter((line) => !leaving.includes(line.id))
        .map((line) => {
          const position = positions.get(line.id);
          return position === undefined ? line : { ...line, position };
        });
      // A line dated for the visit that just came off has no visit date left to point at.
      const remaining = this.state.visits
        .filter((candidate) => candidate.invoiceId === invoice.id && candidate.id !== visit.id)
        .map((candidate) => candidate.visitDate);
      const lost = linesLosingDate(
        lineItems.filter((line) => line.invoiceId === invoice.id),
        visit.visitDate,
        remaining,
      );
      lineItems = lineItems.map((line) =>
        lost.includes(line.id) ? { ...line, serviceDate: null } : line,
      );
    }
    this.commit({
      ...this.state,
      visits: replaceById(this.state.visits, next),
      lineItems,
      invoices: replaceById(this.state.invoices, this.touch(invoice)),
    });
  }

  /**
   * Adds a line copied from a price list item to a draft invoice. On a funded invoice with
   * visits it adds one dated line per visit date (quantity 1 each); it returns the first.
   */
  addLine(invoiceId: string, priceItemId: string, quantity = 1): LineItem {
    const invoice = this.draftInvoice(invoiceId);
    const priceItem = this.state.priceItems.find((item) => item.id === priceItemId);
    if (!priceItem) throw new StoreError("That price list item no longer exists.");
    const first = this.state.lineItems.filter((line) => line.invoiceId === invoiceId).length;
    const dates = serviceDatesForNewLine(this.billToOf(invoice), this.visitDates(invoiceId));
    const added = dates.map((serviceDate, index): LineItem => ({
      id: this.env.newId(),
      ownerId: invoice.ownerId,
      invoiceId,
      position: first + index,
      serviceDate,
      visitId: null,
      ...lineFromPriceItem(priceItem, dates.length > 1 ? 1 : quantity),
    }));
    this.commit({
      ...this.state,
      lineItems: [...this.state.lineItems, ...added],
      invoices: replaceById(this.state.invoices, this.touch(invoice)),
    });
    const [firstLine] = added;
    if (!firstLine) throw new StoreError("That line couldn't be added.");
    return firstLine;
  }

  setLineQuantity(lineId: string, quantity: number): void {
    const line = this.state.lineItems.find((candidate) => candidate.id === lineId);
    if (!line) throw new StoreError("That line no longer exists.");
    const invoice = this.draftInvoice(line.invoiceId);
    // Throws a RangeError unless quantity is a whole number of at least 1.
    multiplyCents(line.unitPriceCents, quantity);
    this.commit({
      ...this.state,
      lineItems: replaceById(this.state.lineItems, { ...line, quantity }),
      invoices: replaceById(this.state.invoices, this.touch(invoice)),
    });
  }

  removeLine(lineId: string): void {
    const line = this.state.lineItems.find((candidate) => candidate.id === lineId);
    if (!line) throw new StoreError("That line no longer exists.");
    const invoice = this.draftInvoice(line.invoiceId);
    const remaining = this.state.lineItems
      .filter((candidate) => candidate.id !== lineId)
      .map((candidate) =>
        candidate.invoiceId === line.invoiceId && candidate.position > line.position
          ? { ...candidate, position: candidate.position - 1 }
          : candidate,
      );
    this.commit({
      ...this.state,
      lineItems: remaining,
      invoices: replaceById(this.state.invoices, this.touch(invoice)),
    });
  }

  /** Turns tax on (at the practice's default rate) or off for a draft invoice. */
  setTax(invoiceId: string, enabled: boolean): void {
    const invoice = this.draftInvoice(invoiceId);
    const next: Invoice = {
      ...this.touch(invoice),
      taxEnabled: enabled,
      taxRateBasisPoints: enabled
        ? this.state.settings.defaultTaxRateBasisPoints
        : invoice.taxRateBasisPoints,
    };
    this.commit({ ...this.state, invoices: replaceById(this.state.invoices, next) });
  }

  sendInvoice(invoiceId: string): Invoice {
    const invoice = this.invoice(invoiceId);
    const lineCount = this.state.lineItems.filter((line) => line.invoiceId === invoiceId).length;
    // markSent checks the status and that there's a line, before anything about Bill to.
    const next = markSent(invoice, lineCount, this.env.now());
    const [problem] = billToProblems({
      billTo: this.billToOf(invoice),
      lines: this.invoiceLines(invoiceId),
      visitDates: this.visitDates(invoiceId),
    });
    if (problem) throw new InvoiceRuleError(problem.message);
    // The number as printed today, kept from now on whatever the settings later say.
    const sent = {
      ...next,
      displayNumber: buildInvoiceNumber(
        this.state.settings.invoiceNumberFormat,
        next.number,
        this.env.today(),
      ),
    };
    this.commit({ ...this.state, invoices: replaceById(this.state.invoices, sent) });
    return sent;
  }

  /**
   * Changes who a draft invoice is billed to: the patient (self-pay) or one of the
   * patient's current fundings. Undated lines are dated when the invoice has one visit date.
   */
  setBillTo(
    invoiceId: string,
    choice: { kind: "patient" } | { kind: "funding"; patientFundingId: string },
  ): Invoice {
    const invoice = this.draftInvoice(invoiceId);
    const patient = this.patient(invoice.patientId);
    let billTo: InvoiceBillTo;
    if (choice.kind === "patient") {
      billTo = billToFor({ patient, funding: null, type: null });
    } else {
      const funding = this.state.patientFundings.find(
        (candidate) =>
          candidate.id === choice.patientFundingId && candidate.patientId === patient.id,
      );
      const type = this.state.fundingTypes.find(
        (candidate) => candidate.id === funding?.fundingTypeId,
      );
      if (!funding || !type || !isFundingActive(funding, this.env.today())) {
        throw new InvoiceRuleError("Pick one of this patient's current fundings.");
      }
      billTo = billToFor({ patient, funding, type });
    }
    const next: Invoice = { ...invoice, billTo, updatedAt: this.env.now() };
    const visitDates = this.visitDates(invoiceId);
    const undated =
      billTo.kind === "funding" ? linesToAutoDate(this.invoiceLines(invoiceId), visitDates) : [];
    this.commit({
      ...this.state,
      invoices: replaceById(this.state.invoices, next),
      lineItems: this.state.lineItems.map((line) =>
        undated.includes(line.id) ? { ...line, serviceDate: visitDates[0] ?? null } : line,
      ),
    });
    return next;
  }

  /** Fills in one of a funded draft invoice's details. */
  setBillToDetail(invoiceId: string, detailId: string, value: string): void {
    const invoice = this.draftInvoice(invoiceId);
    const billTo = this.billToOf(invoice);
    if (billTo.kind !== "funding" || !billTo.details.some((detail) => detail.id === detailId)) {
      throw new InvoiceRuleError("That detail isn't on this invoice.");
    }
    const details = billTo.details.map((detail) =>
      detail.id === detailId ? { ...detail, value: value.trim() } : detail,
    );
    this.commit({
      ...this.state,
      invoices: replaceById(this.state.invoices, {
        ...invoice,
        billTo: { ...billTo, details },
        updatedAt: this.env.now(),
      }),
    });
  }

  /** Sets the address on a self-pay draft invoice, and keeps it on the patient for next time. */
  setSelfPayAddress(invoiceId: string, address: string): void {
    const invoice = this.draftInvoice(invoiceId);
    const billTo = this.billToOf(invoice);
    if (billTo.kind !== "patient") {
      throw new InvoiceRuleError("Only a self-pay invoice has the patient's address.");
    }
    const text = address.trim().slice(0, 500);
    const now = this.env.now();
    const patient = this.patient(invoice.patientId);
    this.commit({
      ...this.state,
      invoices: replaceById(this.state.invoices, {
        ...invoice,
        billTo: { ...billTo, address: text },
        updatedAt: now,
      }),
      patients: replaceById(this.state.patients, {
        ...patient,
        billingAddress: text,
        updatedAt: now,
      }),
    });
  }

  /** Dates a line on a draft invoice with one of the invoice's visit dates, or clears it. */
  setLineServiceDate(lineId: string, serviceDate: string | null): void {
    const line = this.state.lineItems.find((candidate) => candidate.id === lineId);
    if (!line) throw new StoreError("That line no longer exists.");
    const invoice = this.draftInvoice(line.invoiceId);
    if (serviceDate !== null && !this.visitDates(invoice.id).includes(serviceDate)) {
      throw new InvoiceRuleError("Pick one of this invoice's visit dates.");
    }
    this.commit({
      ...this.state,
      lineItems: replaceById(this.state.lineItems, { ...line, serviceDate }),
      invoices: replaceById(this.state.invoices, this.touch(invoice)),
    });
  }

  recordPayment(invoiceId: string): Invoice {
    const next = markPaid(this.invoice(invoiceId), this.env.now());
    this.commit({ ...this.state, invoices: replaceById(this.state.invoices, next) });
    return next;
  }

  undoPayment(invoiceId: string): Invoice {
    const next = undoPaid(this.invoice(invoiceId), this.env.now());
    this.commit({ ...this.state, invoices: replaceById(this.state.invoices, next) });
    return next;
  }

  /**
   * Cancels a sent invoice: it keeps its number and a copy of its visit dates, and
   * its visits go back to Ready to invoice.
   */
  cancelInvoice(invoiceId: string): Invoice {
    const invoice = this.invoice(invoiceId);
    const now = this.env.now();
    const onIt = this.state.visits.filter((visit) => visit.invoiceId === invoiceId);
    const next = markCancelled(
      invoice,
      onIt.map((visit) => visit.visitDate),
      now,
    );
    let visits = this.state.visits;
    for (const visit of onIt) {
      visits = replaceById(visits, { ...visit, invoiceId: null, updatedAt: now });
    }
    this.commit({ ...this.state, invoices: replaceById(this.state.invoices, next), visits });
    return next;
  }

  // Funding types and patient fundings ------------------------------------------------

  /**
   * Saves a funding type: a new one without an `id`, otherwise that one. Draft invoices
   * billed through any funding of this type take the new recipient and detail labels.
   */
  saveFundingType(input: FundingTypeDraft & { id?: string }): FundingType {
    const draft: FundingTypeDraft = {
      name: input.name.trim(),
      recipientName: input.recipientName.trim(),
      recipientAddress: input.recipientAddress.trim(),
      details: input.details.map((detail) => ({ ...detail, label: detail.label.trim() })),
    };
    const [firstError] = fundingTypeErrors(draft);
    if (firstError) throw new FundingRuleError(firstError.message);
    const now = this.env.now();
    if (input.id === undefined) {
      const type = checkedFundingType({
        ...draft,
        id: this.env.newId(),
        ownerId: this.state.profile.ownerId,
        createdAt: now,
        updatedAt: now,
      });
      this.commit({ ...this.state, fundingTypes: [...this.state.fundingTypes, type] });
      return type;
    }
    const type = checkedFundingType({ ...this.fundingType(input.id), ...draft, updatedAt: now });
    const invoices = this.state.patientFundings
      .filter((funding) => funding.fundingTypeId === type.id)
      .reduce((all, funding) => this.refreshDrafts(all, type, funding), this.state.invoices);
    this.commit({
      ...this.state,
      fundingTypes: replaceById(this.state.fundingTypes, type),
      invoices,
    });
    return type;
  }

  /**
   * Deletes a funding type nobody is currently billed through; its ended fundings lose their
   * link to it. Invoices keep their own copy of the details.
   */
  deleteFundingType(id: string): void {
    this.fundingType(id);
    const own = this.state.patientFundings.filter((funding) => funding.fundingTypeId === id);
    if (fundingTypeUsage(id, own, this.env.today()) > 0) {
      throw new FundingRuleError("Move this type's patients to another type before deleting it.");
    }
    const now = this.env.now();
    this.commit({
      ...this.state,
      fundingTypes: this.state.fundingTypes.filter((type) => type.id !== id),
      patientFundings: this.state.patientFundings.map((funding) =>
        funding.fundingTypeId === id
          ? { ...funding, fundingTypeId: null, updatedAt: now }
          : funding,
      ),
    });
  }

  /** Starts a funding for a patient. Every detail shown on invoices needs a value. */
  addPatientFunding(input: {
    patientId: string;
    fundingTypeId: string;
    detailValues: Record<string, string>;
    periodStart: string | null;
    periodEnd: string | null;
  }): PatientFunding {
    const patient = this.patient(input.patientId);
    const type = this.fundingType(input.fundingTypeId);
    const detailValues = this.checkedFundingValues(type, input);
    const now = this.env.now();
    const funding = patientFundingSchema.parse({
      id: this.env.newId(),
      ownerId: patient.ownerId,
      patientId: patient.id,
      fundingTypeId: type.id,
      detailValues,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      endedOn: null,
      createdAt: now,
      updatedAt: now,
    });
    this.commit({ ...this.state, patientFundings: [...this.state.patientFundings, funding] });
    return funding;
  }

  /** Changes a funding's values and period. Draft invoices billed through it take the new values. */
  updatePatientFunding(
    id: string,
    input: {
      detailValues: Record<string, string>;
      periodStart: string | null;
      periodEnd: string | null;
    },
  ): PatientFunding {
    const existing = this.patientFunding(id);
    const type = this.fundingType(existing.fundingTypeId ?? "");
    const detailValues = this.checkedFundingValues(type, input);
    const funding = patientFundingSchema.parse({
      ...existing,
      detailValues,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      updatedAt: this.env.now(),
    });
    this.commit({
      ...this.state,
      patientFundings: replaceById(this.state.patientFundings, funding),
      invoices: this.refreshDrafts(this.state.invoices, type, funding),
    });
    return funding;
  }

  /** Ends a funding today. New invoices stop using it; invoices already made keep it. */
  endPatientFunding(id: string): PatientFunding {
    return this.setFundingEnded(id, this.env.today());
  }

  /** Takes back "End funding". */
  undoEndPatientFunding(id: string): PatientFunding {
    return this.setFundingEnded(id, null);
  }

  private setFundingEnded(id: string, endedOn: string | null): PatientFunding {
    const funding = { ...this.patientFunding(id), endedOn, updatedAt: this.env.now() };
    this.commit({
      ...this.state,
      patientFundings: replaceById(this.state.patientFundings, funding),
    });
    return funding;
  }

  // Settings ------------------------------------------------------------------

  /**
   * Saves the profile with trimmed values. Refused while a field shown on invoices
   * is empty; screens show `profileErrors` under each field before calling this.
   */
  saveProfile(fields: ProfileFields): Profile {
    const trimmed: ProfileFields = {
      fullName: { ...fields.fullName, value: fields.fullName.value.trim() },
      title: { ...fields.title, value: fields.title.value.trim() },
      clinicName: { ...fields.clinicName, value: fields.clinicName.value.trim() },
      address: { ...fields.address, value: fields.address.value.trim() },
      phone: { ...fields.phone, value: fields.phone.value.trim() },
    };
    const [firstError] = profileErrors(trimmed);
    if (firstError) throw new StoreError(firstError.message);
    const profile: Profile = { ...this.state.profile, ...trimmed, updatedAt: this.env.now() };
    this.commit({ ...this.state, profile });
    return profile;
  }

  /** Adds a price list item. The name is required and the price is in whole cents. */
  addPriceItem(input: { name: string; unitPriceCents: number }): PriceItem {
    const now = this.env.now();
    const item = this.validPriceItem({
      id: this.env.newId(),
      ownerId: this.state.profile.ownerId,
      name: input.name,
      unitPriceCents: input.unitPriceCents,
      createdAt: now,
      updatedAt: now,
    });
    this.commit({ ...this.state, priceItems: [...this.state.priceItems, item] });
    return item;
  }

  /**
   * Changes a price list item. Invoices already holding it keep the name and price
   * they copied.
   */
  updatePriceItem(id: string, input: { name: string; unitPriceCents: number }): PriceItem {
    const current = this.state.priceItems.find((item) => item.id === id);
    if (!current) throw new StoreError("That price list item no longer exists.");
    const item = this.validPriceItem({
      ...current,
      name: input.name,
      unitPriceCents: input.unitPriceCents,
      updatedAt: this.env.now(),
    });
    this.commit({ ...this.state, priceItems: replaceById(this.state.priceItems, item) });
    return item;
  }

  /** Undo for `removePriceItem`: the item again with its own id, name and price. */
  restorePriceItem(removed: PriceItem): PriceItem {
    const existing = this.state.priceItems.find((item) => item.id === removed.id);
    if (existing) return existing;
    const item = this.validPriceItem({ ...removed, updatedAt: this.env.now() });
    this.commit({ ...this.state, priceItems: [...this.state.priceItems, item] });
    return item;
  }

  /** Removes a price list item. Lines copied from it stay as they are. */
  removePriceItem(id: string): void {
    if (!this.state.priceItems.some((item) => item.id === id)) {
      throw new StoreError("That price list item no longer exists.");
    }
    this.commit({
      ...this.state,
      priceItems: this.state.priceItems.filter((item) => item.id !== id),
      lineItems: this.state.lineItems.map((line) =>
        line.priceItemId === id ? { ...line, priceItemId: null } : line,
      ),
    });
  }

  /**
   * Saves the default tax rate (basis points) and how invoice numbers are built,
   * including the starting number (never below a number already used).
   */
  saveSettings(input: SettingsInput): PracticeSettings {
    const parsed = practiceSettingsSchema.safeParse({
      ...this.state.settings,
      ...input,
      updatedAt: this.env.now(),
    });
    if (!parsed.success) {
      const [field, part] = parsed.error.issues[0]?.path ?? [];
      throw new StoreError(
        field === "invoiceNumberFormat" && part === "prefix"
          ? "Keep the invoice number prefix to 20 characters or fewer."
          : field === "invoiceNumberFormat"
            ? "That invoice number format can't be saved. Check its parts and digits."
            : field === "invoiceNumberStart"
              ? (invoiceNumberStartProblem(input.invoiceNumberStart, 1) ??
                "Enter a whole number of at least 1.")
              : "Enter a tax rate from 0 to 100%.",
      );
    }
    // Only a new starting number is checked: one saved earlier, now below the numbers
    // used since, does no harm (the next number is never below the highest + 1).
    const problem =
      parsed.data.invoiceNumberStart === this.state.settings.invoiceNumberStart
        ? null
        : invoiceNumberStartProblem(
            parsed.data.invoiceNumberStart,
            highestInvoiceNumber(this.state.invoices) + 1,
          );
    if (problem) throw new StoreError(problem);
    this.commit({ ...this.state, settings: parsed.data });
    return parsed.data;
  }

  /**
   * Saves the profile choices (practice type, payers, how often it invoices, the draft
   * day), marks the practice as set up and, when it has no note templates yet, adds
   * its profile's built-in ones.
   */
  completeOnboarding(input: ProfileSettingsInput): PracticeSettings {
    const now = this.env.now();
    const parsed = practiceSettingsSchema.safeParse({
      ...this.state.settings,
      ...input,
      onboardedAt: this.state.settings.onboardedAt ?? now,
      updatedAt: now,
    });
    if (!parsed.success) {
      throw new StoreError("Choose at least one payer and a draft day from 1 to 28.");
    }
    const noteTemplates =
      this.state.noteTemplates.length > 0
        ? this.state.noteTemplates
        : BUILT_IN_TEMPLATES.map((template): NoteTemplate => ({
            ...template,
            sections: [...template.sections],
            id: this.env.newId(),
            ownerId: parsed.data.ownerId,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          }));
    this.commit({ ...this.state, settings: parsed.data, noteTemplates });
    return parsed.data;
  }

  /**
   * Saves the practice profile choices like `completeOnboarding`, without marking the
   * practice as set up again or adding templates. Tax and invoice numbers stay as they are.
   */
  saveProfileSettings(input: ProfileSettingsInput): PracticeSettings {
    const parsed = practiceSettingsSchema.safeParse({
      ...this.state.settings,
      ...input,
      updatedAt: this.env.now(),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      throw new StoreError(
        field === "draftDay"
          ? "Choose a draft day from 1 to 28."
          : field === "billingPayers"
            ? "Choose between one and four different payers."
            : field === "patientFieldGroups"
              ? "Choose each patient field only once."
              : field === "customFields"
                ? "Give each of your own fields its own name."
                : "Choose one of the listed options.",
      );
    }
    if (input.customFields === undefined) {
      this.commit({ ...this.state, settings: parsed.data });
      return parsed.data;
    }
    // As in the data layer: values filled in for a field follow its name and invoice switch.
    const now = parsed.data.updatedAt;
    const changed = new Map<string, Patient>();
    const patients = this.state.patients.map((patient) => {
      const customDetails = followPracticeFields(patient.customDetails, parsed.data.customFields);
      if (JSON.stringify(customDetails) === JSON.stringify(patient.customDetails)) return patient;
      const next = { ...patient, customDetails, updatedAt: now };
      changed.set(next.id, next);
      return next;
    });
    const invoices = this.state.invoices.map((invoice) => {
      const patient = changed.get(invoice.patientId);
      return invoice.status === "draft" && patient
        ? { ...invoice, patientDetails: invoicePatientDetails(patient), updatedAt: now }
        : invoice;
    });
    this.commit({ ...this.state, settings: parsed.data, patients, invoices });
    return parsed.data;
  }

  private noteTemplate(id: string): NoteTemplate {
    const found = this.state.noteTemplates.find((template) => template.id === id);
    if (!found) throw new StoreError("That note template no longer exists.");
    return found;
  }

  /** The templates with `saved` in place (or added), and the default taken from the others when it's the default. */
  private withTemplate(saved: NoteTemplate, now: string): NoteTemplate[] {
    const others = this.state.noteTemplates.map((template) =>
      saved.isDefault && template.id !== saved.id && template.isDefault
        ? { ...template, isDefault: false, updatedAt: now }
        : template,
    );
    return others.some((template) => template.id === saved.id)
      ? replaceById(others, saved)
      : [...others, saved];
  }

  /**
   * Adds a note template (no `id`, placed last) or changes one. Making it the default
   * takes the default from the others. An archived template can't be the default.
   */
  saveNoteTemplate(input: NoteTemplateInput): NoteTemplate {
    const now = this.env.now();
    let saved: NoteTemplate;
    if (input.id === undefined) {
      const last = Math.max(-1, ...this.state.noteTemplates.map((template) => template.position));
      saved = checkedNoteTemplate({
        id: this.env.newId(),
        ownerId: this.state.settings.ownerId,
        name: input.name,
        description: input.description,
        sections: [...input.sections],
        isDefault: input.isDefault,
        position: last + 1,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      const current = this.noteTemplate(input.id);
      saved = checkedNoteTemplate({
        ...current,
        name: input.name,
        description: input.description,
        sections: [...input.sections],
        isDefault: input.isDefault,
        updatedAt: now,
      });
      if (saved.isDefault && saved.archivedAt !== null) {
        throw new StoreError("Restore this template before making it the default.");
      }
    }
    this.commit({ ...this.state, noteTemplates: this.withTemplate(saved, now) });
    return saved;
  }

  /** Archives a template (it stays on the notes written from it); it stops being the default. */
  archiveNoteTemplate(id: string): NoteTemplate {
    const now = this.env.now();
    const next = { ...this.noteTemplate(id), isDefault: false, archivedAt: now, updatedAt: now };
    this.commit({ ...this.state, noteTemplates: replaceById(this.state.noteTemplates, next) });
    return next;
  }

  /** Undo for `archiveNoteTemplate`. It isn't the default again. */
  restoreNoteTemplate(id: string): NoteTemplate {
    const next = { ...this.noteTemplate(id), archivedAt: null, updatedAt: this.env.now() };
    this.commit({ ...this.state, noteTemplates: replaceById(this.state.noteTemplates, next) });
    return next;
  }

  /** Moves a template to a place in the list (0 is first; past the end means last). */
  moveNoteTemplate(id: string, position: number): NoteTemplate[] {
    const moving = this.noteTemplate(id);
    if (!Number.isInteger(position) || position < 0) {
      throw new StoreError("Choose a place in the list.");
    }
    const others = inListOrder(this.state.noteTemplates).filter((template) => template.id !== id);
    others.splice(Math.min(position, others.length), 0, moving);
    const now = this.env.now();
    const result = others.map((template, index) =>
      template.position === index ? template : { ...template, position: index, updatedAt: now },
    );
    this.commit({ ...this.state, noteTemplates: result });
    return result;
  }

  /**
   * Saves the invoice style (desktop only). Invoices show the new style straight
   * away, including ones already sent, since the style isn't stored per invoice.
   */
  saveInvoiceStyle(input: {
    accentColor: AccentColor;
    font: InvoiceFont;
    headerLayout: HeaderLayout;
    footerNote: string;
    logoPath: string | null;
    footerLogoPath: string | null;
    showMadeWith: boolean;
  }): InvoiceStyle {
    const parsed = invoiceStyleSchema.safeParse({
      ...this.state.invoiceStyle,
      ...input,
      updatedAt: this.env.now(),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      throw new StoreError(
        field === "footerNote"
          ? "Keep the footer note to 500 characters or fewer."
          : field === "logoPath" || field === "footerLogoPath"
            ? "That logo couldn't be used. Choose the image again."
            : "Choose one of the listed options.",
      );
    }
    this.commit({ ...this.state, invoiceStyle: parsed.data });
    return parsed.data;
  }

  private validPriceItem(candidate: PriceItem): PriceItem {
    if (candidate.name.trim() === "") throw new StoreError("Give the item a name.");
    if (!Number.isSafeInteger(candidate.unitPriceCents) || candidate.unitPriceCents < 0) {
      throw new StoreError("Enter a price of $0.00 or more.");
    }
    return priceItemSchema.parse(candidate);
  }
}
