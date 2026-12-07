import type {
  NoteTemplateInput,
  PatientWriteInput,
  PracticeData,
  ProfileSettingsInput,
  RemovedVisit,
  StructuredNote,
} from "@kineo/data";
import type {
  AccentColor,
  FundingType,
  FundingTypeDraft,
  HeaderLayout,
  Invoice,
  InvoiceFont,
  InvoiceDateFormat,
  InvoiceNumberFormat,
  InvoiceStyle,
  LineItem,
  NoteTemplate,
  Patient,
  PatientFunding,
  PracticeSettings,
  PriceItem,
  Profile,
  ProfileFields,
  Visit,
  VisitItem,
  VisitItemDraft,
  VisitSections,
} from "@kineo/shared";

/** What Price list and tax saves besides the price list itself. */
export interface SettingsInput {
  defaultTaxRateBasisPoints: number;
  invoiceNumberFormat: InvoiceNumberFormat;
  invoiceNumberStart: number;
  invoiceDateFormat: InvoiceDateFormat;
}

export interface InvoiceStyleInput {
  accentColor: AccentColor;
  font: InvoiceFont;
  headerLayout: HeaderLayout;
  footerNote: string;
  /** What `uploadLogo` returned, or null for no logo. */
  logoPath: string | null;
  /** What `uploadLogo` returned for the footer logo, or null for none. */
  footerLogoPath: string | null;
  showMadeWith: boolean;
}

/**
 * What the screens read and change, through the local database (LiveStore; tests
 * run it over an in-memory database, see test/testStore.ts). Actions reject with an
 * error whose message is safe to show (see userMessage) when a rule refuses the change.
 */
export interface PracticeStore {
  /** Everything the screens show, or null until it's first been read. */
  getState: () => PracticeData | null;
  subscribe: (listener: () => void) => () => void;

  /** Email and phone are required for a new patient, and a child needs a parent's name. */
  addPatient(input: PatientWriteInput): Promise<Patient>;
  /** Fields left out keep their saved values. */
  updatePatient(patientId: string, input: PatientWriteInput): Promise<Patient>;
  /**
   * Saves a note as a new visit on `visitDate` (YYYY-MM-DD; today when left out),
   * with its items.
   */
  saveVisit(
    patientId: string,
    note: string,
    visitDate?: string,
    items?: readonly VisitItemDraft[],
    structured?: StructuredNote,
  ): Promise<Visit>;
  /** Rewrites a visit's structured note (template and sections). Refused once paid. */
  saveVisitSections(
    visitId: string,
    templateId: string,
    sections: NonNullable<VisitSections>,
  ): Promise<Visit>;
  /** Replaces a visit's items. Refused once the visit is on an invoice. */
  setVisitItems(visitId: string, items: readonly VisitItemDraft[]): Promise<VisitItem[]>;
  /** Moves a visit that isn't on an invoice to another day (never after today). */
  setVisitDate(visitId: string, visitDate: string): Promise<Visit>;
  /** Deletes a visit that isn't on an invoice; resolves to it with its items, for `restoreVisit` (Undo). */
  deleteVisit(visitId: string): Promise<RemovedVisit>;
  restoreVisit(visit: Visit | RemovedVisit): Promise<Visit>;
  addToNote(visitId: string, text: string): Promise<Visit>;
  replaceNote(visitId: string, text: string): Promise<Visit>;

  /**
   * Puts the visits on a new draft invoice, or on the patient's newest draft when they
   * already have one; resolves to that invoice.
   */
  createInvoice(patientId: string, visitIds: readonly string[]): Promise<Invoice>;
  /** Deletes a draft invoice (anything else is refused); its visits go back to Ready to invoice. */
  deleteDraftInvoice(invoiceId: string): Promise<void>;
  /**
   * Care homes: adds last month's prorated charge to a draft for each person with a monthly
   * rate (when the practice invoices monthly and today has reached its draft day). Running it
   * again adds nothing. Resolves to the invoices it added a line to; nothing is sent.
   */
  runMonthlyInvoices(): Promise<Invoice[]>;
  setVisitOnInvoice(invoiceId: string, visitId: string, included: boolean): Promise<void>;
  addLine(invoiceId: string, priceItemId: string, quantity?: number): Promise<LineItem>;
  setLineQuantity(lineId: string, quantity: number): Promise<void>;
  removeLine(lineId: string): Promise<void>;
  setTax(invoiceId: string, enabled: boolean): Promise<void>;
  sendInvoice(invoiceId: string): Promise<Invoice>;
  recordPayment(invoiceId: string): Promise<Invoice>;
  undoPayment(invoiceId: string): Promise<Invoice>;
  cancelInvoice(invoiceId: string): Promise<Invoice>;

  saveFundingType(input: FundingTypeDraft & { id?: string }): Promise<FundingType>;
  deleteFundingType(id: string): Promise<void>;
  addPatientFunding(input: {
    patientId: string;
    fundingTypeId: string;
    detailValues: Record<string, string>;
    periodStart: string | null;
    periodEnd: string | null;
  }): Promise<PatientFunding>;
  updatePatientFunding(
    id: string,
    input: {
      detailValues: Record<string, string>;
      periodStart: string | null;
      periodEnd: string | null;
    },
  ): Promise<PatientFunding>;
  endPatientFunding(id: string): Promise<PatientFunding>;
  undoEndPatientFunding(id: string): Promise<PatientFunding>;

  setBillTo(
    invoiceId: string,
    choice: { kind: "patient" } | { kind: "funding"; patientFundingId: string },
  ): Promise<Invoice>;
  setBillToDetail(invoiceId: string, detailId: string, value: string): Promise<void>;
  setSelfPayAddress(invoiceId: string, address: string): Promise<void>;
  setLineServiceDate(lineId: string, serviceDate: string | null): Promise<void>;

  saveProfile(fields: ProfileFields): Promise<Profile>;
  addPriceItem(input: { name: string; unitPriceCents: number }): Promise<PriceItem>;
  updatePriceItem(id: string, input: { name: string; unitPriceCents: number }): Promise<PriceItem>;
  removePriceItem(id: string): Promise<void>;
  /** Puts back a just-removed price list item with its id, name and price (Undo). */
  restorePriceItem(item: PriceItem): Promise<PriceItem>;
  saveSettings(input: SettingsInput): Promise<PracticeSettings>;
  saveInvoiceStyle(input: InvoiceStyleInput): Promise<InvoiceStyle>;
  /**
   * Saves the practice's profile choices, marks it as set up (so onboarding no longer
   * shows) and adds the built-in note templates when it has none.
   */
  completeOnboarding(input: ProfileSettingsInput): Promise<PracticeSettings>;
  /**
   * Saves the practice profile (kind of practice, words, patient fields, payers, how
   * often it invoices, draft day). Tax and invoice numbers are left as they are, and
   * nothing is added or removed (note templates stay as they are).
   */
  saveProfileSettings(input: ProfileSettingsInput): Promise<PracticeSettings>;

  /**
   * Adds a note template (no `id`, placed last) or changes one. Making it the default
   * takes the default from the others; an archived template can't be the default.
   */
  saveNoteTemplate(input: NoteTemplateInput): Promise<NoteTemplate>;
  /** Archives a template (never deleted, and no longer the default). */
  archiveNoteTemplate(id: string): Promise<NoteTemplate>;
  /** Undo for `archiveNoteTemplate`; it doesn't become the default again. */
  restoreNoteTemplate(id: string): Promise<NoteTemplate>;
  /** Moves a template to a place in the list (0 is first; past the end means last). */
  moveNoteTemplate(id: string, position: number): Promise<NoteTemplate[]>;

  /**
   * Whether a new invoice hasn't reached the server yet. Until it has, the server
   * may still change its number (another device used it), so it can't be sent.
   * Changes are announced through `subscribe`.
   */
  isInvoicePending: (invoiceId: string) => boolean;

  /** Stores a chosen logo image; resolves to the value to save as `logoPath`. */
  uploadLogo(file: File): Promise<string>;
  /** An image source for a saved `logoPath` (null when there's no logo). */
  logoSrc(logoPath: string | null): Promise<string | null>;
}
