import {
  DEFAULT_INVOICE_DATE_FORMAT,
  DEFAULT_INVOICE_NUMBER_FORMAT,
  FundingRuleError,
  InvoiceRuleError,
  NoteRuleError,
  addToNote,
  assertVisitDeletable,
  assertVisitItemsEditable,
  assertVisitRedatable,
  addVisitToInvoice,
  billToFor,
  sendProblems,
  billingMonthFor,
  BUILT_IN_TEMPLATES,
  followPracticeFields,
  dayInputValue,
  defaultBillTo,
  fundingTypeErrors,
  fundingTypeSchema,
  fundingTypeUsage,
  invoiceLocks,
  invoicePatientDetails,
  invoiceSchema,
  invoiceStyleSchema,
  lineFromPriceItem,
  lineItemSchema,
  monthlyLine,
  noteTemplateSchema,
  profileDetailsSchema,
  sectionsToNoteText,
  visitSectionsSchema,
  daysInResidence,
  linesFromVisitItems,
  linesLeavingWithVisit,
  linesLosingDate,
  linesToAutoDate,
  markCancelled,
  markPaid,
  markSent,
  multiplyCents,
  buildInvoiceNumber,
  invoiceNumberStartProblem,
  nextInvoiceNumber,
  normalisePatientDetails,
  patientDetailsErrors,
  patientFundingErrors,
  patientFundingSchema,
  patientSchema,
  practiceSettingsSchema,
  priceItemSchema,
  profileErrors,
  refreshDraftBillTo,
  removeVisitFromInvoice,
  resolvedBillTo,
  replaceNote,
  serviceDatesForNewLine,
  isFundingActive,
  undoPaid,
  visitDateProblem,
  visitItemSchema,
  visitSchema,
  type AccentColor,
  type FundingType,
  type FundingTypeDraft,
  type HeaderLayout,
  type InvoiceBillTo,
  type Invoice,
  type InvoiceFont,
  type InvoiceDateFormat,
  type InvoiceNumberFormat,
  type InvoiceStatus,
  type InvoiceStyle,
  type LineItem,
  type NoteTemplate,
  type NoteTemplateSection,
  type Patient,
  type PatientCustomDetailInput,
  type PatientDetailsErrorField,
  type PatientDetailsErrors,
  type PatientFunding,
  type BillingPayer,
  type InvoiceFrequency,
  type PatientFieldGroup,
  type PersonTerm,
  type CustomPersonTerm,
  type PracticeCustomField,
  type ProfileDetails,
  type VisitSections,
  type PracticeSettings,
  type PriceItem,
  type Profile,
  type ProfileFields,
  type Visit,
  type VisitItem,
  type VisitItemDraft,
} from "@kineo/shared";
import type { WritableDatabase, WriteContext } from "./database";
import {
  RowError,
  profileDetailsToJson,
  toFundingType,
  toInvoice,
  toLineItem,
  toNoteTemplate,
  toPatient,
  toPatientFunding,
  toPriceItem,
  toProfile,
  toSettings,
  toVisit,
  toVisitItem,
} from "./mappers";
import { ownRowId, type OwnRowTable } from "./ownRowId";
import { PENDING_INVOICES_QUERY } from "./pendingInvoices";
import type {
  FundingTypeRow,
  InvoiceLineRow,
  InvoiceRow,
  NoteTemplateRow,
  PatientFundingRow,
  PatientRow,
  PracticeSettingsRow,
  PriceItemRow,
  ProfileRow,
  VisitItemRow,
  VisitRow,
} from "./schema";

/** Input for adding or updating a patient's details. */
export interface PatientWriteInput {
  fullName: string;
  reasonForVisit: string;
  isChild?: boolean;
  parentNames?: readonly string[];
  parentNamesOnInvoice?: boolean;
  email?: string;
  emailOnInvoice?: boolean;
  phone?: string;
  phoneOnInvoice?: boolean;
  customDetails?: readonly PatientCustomDetailInput[];
  /** Room, stay dates, contacts, monthly rate and the like; checked against the shared schema. */
  profileDetails?: ProfileDetails;
}

/** A note written in a template's sections: the template and what was written in each. */
export interface StructuredNote {
  templateId: string;
  sections: NonNullable<VisitSections>;
}

/** What a practice chooses about how it works (the practice profile). */
export interface ProfileSettingsInput {
  personTerm: PersonTerm | null;
  /** The practice's own word for one and several, which wins over personTerm; null clears it. Left as it is when not given. */
  customPersonTerm?: CustomPersonTerm | null;
  patientFieldGroups: readonly PatientFieldGroup[] | null;
  /** Left as they are when not given. */
  customFields?: readonly PracticeCustomField[];
  billingPayers: readonly BillingPayer[];
  invoiceFrequency: InvoiceFrequency;
  draftDay: number;
}

/** A note template to add (no `id`) or change. */
export interface NoteTemplateInput {
  id?: string;
  name: string;
  description: string;
  sections: readonly NoteTemplateSection[];
  isDefault: boolean;
}

/** A deleted visit with its items, as `deleteVisit` returns it and `restoreVisit` takes it back. */
export type RemovedVisit = Visit & { items: VisitItem[] };

/** A change that couldn't be made, such as a record that's gone. The message is safe to show. */
export class WriteError extends Error {
  override name = "WriteError";
}

/** What writes need from outside, so tests can fix them. */
export interface WriteEnvironment {
  /** The signed-in practitioner's Clerk user ID. */
  ownerId: string;
  /** Current time, ISO 8601. */
  now: () => string;
  /** Today's date, YYYY-MM-DD, in the practitioner's time zone. */
  today: () => string;
  newId: () => string;
}

/**
 * Writes to the local database, following the rules in `@kineo/shared`. Each write is one transaction: it reads the current
 * rows, applies the rule, then writes, so a sync arriving in between can't slip
 * past a lock. PowerSync uploads the change afterwards.
 */
export class PracticeWriter {
  constructor(
    private readonly db: WritableDatabase,
    private readonly env: WriteEnvironment,
  ) {}

  // Patients and notes (D9) --------------------------------------------------

  async addPatient(input: PatientWriteInput): Promise<Patient> {
    const normalised = normalisePatientDetails(input);
    const profileDetails = checkedProfileDetails(input.profileDetails);
    return this.db.writeTransaction(async (tx) => {
      // As on the server: email and phone are needed only while those fields are shown.
      const required =
        (await this.readSettings(tx)).patientFieldGroups?.includes("contact") ?? true;
      const error = firstPatientDetailsError(patientDetailsErrors(normalised, { required }));
      if (error) throw new WriteError(error);
      const now = this.env.now();
      const reason = input.reasonForVisit.trim();
      const patient = patientSchema.parse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
        fullName: normalised.fullName,
        reasonForVisit: reason === "" ? null : reason,
        billingAddress: "",
        isChild: normalised.isChild,
        parentNames: normalised.parentNames,
        parentNamesOnInvoice: normalised.parentNamesOnInvoice,
        email: normalised.email,
        emailOnInvoice: normalised.emailOnInvoice,
        phone: normalised.phone,
        phoneOnInvoice: normalised.phoneOnInvoice,
        customDetails: normalised.customDetails,
        detailsRequired: required,
        profileDetails,
        createdAt: now,
        updatedAt: now,
      });
      await tx.execute(
        `INSERT INTO patients (
           id, owner_id, full_name, reason_for_visit, is_child, parent_names,
           parent_names_on_invoice, email, email_on_invoice, phone, phone_on_invoice,
           custom_details, details_required, profile_details, created_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          patient.id,
          patient.ownerId,
          patient.fullName,
          patient.reasonForVisit,
          patient.isChild ? 1 : 0,
          JSON.stringify(patient.parentNames),
          patient.parentNamesOnInvoice ? 1 : 0,
          patient.email,
          patient.emailOnInvoice ? 1 : 0,
          patient.phone,
          patient.phoneOnInvoice ? 1 : 0,
          serializePatientCustomDetails(patient.customDetails),
          required ? 1 : 0,
          profileDetailsToJson(patient.profileDetails),
          now,
          now,
        ],
      );
      return patient;
    });
  }

  /**
   * Corrects a patient's details. Draft invoices billed to the patient themselves
   * take the new name, and all draft invoices refresh their copied patient details;
   * sent, paid and cancelled ones keep what they were sent with.
   */
  async updatePatient(patientId: string, input: PatientWriteInput): Promise<Patient> {
    const reason = input.reasonForVisit.trim();
    const profileDetails =
      input.profileDetails === undefined ? undefined : checkedProfileDetails(input.profileDetails);
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<PatientRow>(
        "SELECT * FROM patients WHERE id = ? AND owner_id = ?",
        [patientId, this.env.ownerId],
      );
      if (!row) throw new WriteError("That patient no longer exists.");
      const current = toPatient(row);
      const merged: PatientWriteInput = {
        fullName: input.fullName,
        reasonForVisit: input.reasonForVisit,
        isChild: input.isChild ?? current.isChild,
        parentNames: input.parentNames ?? current.parentNames,
        parentNamesOnInvoice: input.parentNamesOnInvoice ?? current.parentNamesOnInvoice,
        email: input.email ?? current.email,
        emailOnInvoice: input.emailOnInvoice ?? current.emailOnInvoice,
        phone: input.phone ?? current.phone,
        phoneOnInvoice: input.phoneOnInvoice ?? current.phoneOnInvoice,
        customDetails: input.customDetails ?? current.customDetails,
      };
      const normalised = normalisePatientDetails(merged);
      const error = firstPatientDetailsError(
        patientDetailsErrors(normalised, { required: current.detailsRequired }),
      );
      if (error) throw new WriteError(error);
      const now = this.env.now();
      const patient = patientSchema.parse({
        ...current,
        ...normalised,
        reasonForVisit: reason === "" ? null : reason,
        detailsRequired: current.detailsRequired,
        profileDetails: profileDetails ?? current.profileDetails,
        updatedAt: now,
      });
      await tx.execute(
        `UPDATE patients SET
           full_name = ?, reason_for_visit = ?, is_child = ?, parent_names = ?,
           parent_names_on_invoice = ?, email = ?, email_on_invoice = ?, phone = ?,
           phone_on_invoice = ?, custom_details = ?, profile_details = ?, updated_at = ?
         WHERE id = ?`,
        [
          patient.fullName,
          patient.reasonForVisit,
          patient.isChild ? 1 : 0,
          JSON.stringify(patient.parentNames),
          patient.parentNamesOnInvoice ? 1 : 0,
          patient.email,
          patient.emailOnInvoice ? 1 : 0,
          patient.phone,
          patient.phoneOnInvoice ? 1 : 0,
          serializePatientCustomDetails(patient.customDetails),
          profileDetailsToJson(patient.profileDetails),
          now,
          patient.id,
        ],
      );
      await tx.execute(
        `UPDATE invoices SET bill_to_name = ?, updated_at = ?
         WHERE patient_id = ? AND owner_id = ? AND status = 'draft'
           AND (bill_to_kind IS NULL OR bill_to_kind = 'patient')
           AND bill_to_name IS NOT ?`,
        [patient.fullName, now, patient.id, this.env.ownerId, patient.fullName],
      );
      const nextPatientDetails = JSON.stringify(invoicePatientDetails(patient));
      await tx.execute(
        `UPDATE invoices SET patient_details = ?, updated_at = ?
         WHERE patient_id = ? AND owner_id = ? AND status = 'draft'
           AND patient_details IS NOT ?`,
        [nextPatientDetails, now, patient.id, this.env.ownerId, nextPatientDetails],
      );
      return patient;
    });
  }

  /**
   * Saves a note as a new visit, on `visitDate` (today unless given; never a later
   * day). Empty notes are refused. With `structured`, the note was written in a
   * template's sections: they're stored as written and the plain `note` is filled
   * from them (`note` is then ignored).
   */
  async saveVisit(
    patientId: string,
    note: string,
    visitDate?: string,
    items: readonly VisitItemDraft[] = [],
    structured?: StructuredNote,
  ): Promise<Visit> {
    if (!structured && note.trim() === "") {
      throw new NoteRuleError("Write a note before saving the visit.");
    }
    const date = visitDate ?? this.env.today();
    const dateProblem = visitDateProblem(date, this.env.today());
    if (dateProblem) throw new NoteRuleError(dateProblem);
    return this.db.writeTransaction(async (tx) => {
      const patient = await tx.getOptional<{ id: string }>(
        "SELECT id FROM patients WHERE id = ? AND owner_id = ?",
        [patientId, this.env.ownerId],
      );
      if (!patient) throw new WriteError("That patient no longer exists.");
      const written = structured ? await this.structuredNote(tx, structured) : null;
      const text = written ? written.text : note.trim();
      if (text === "") throw new NoteRuleError("Write a note before saving the visit.");
      const now = this.env.now();
      const visit = visitSchema.parse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
        patientId,
        visitDate: date,
        note: text,
        noteEditedAt: now,
        invoiceId: null,
        templateId: written ? written.templateId : null,
        sections: written ? written.sections : null,
        createdAt: now,
        updatedAt: now,
      });
      await this.insertVisit(tx, visit, now);
      for (const item of this.buildVisitItems(visit.id, items, now)) {
        await this.insertVisitItem(tx, item);
      }
      return visit;
    });
  }

  private async insertVisit(tx: WriteContext, visit: Visit, updatedAt: string): Promise<void> {
    await tx.execute(
      `INSERT INTO visits (id, owner_id, patient_id, visit_date, note, note_edited_at, invoice_id,
         template_id, sections, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
      [
        visit.id,
        this.env.ownerId,
        visit.patientId,
        visit.visitDate,
        visit.note,
        visit.noteEditedAt,
        visit.templateId,
        visit.sections === null ? null : JSON.stringify(visit.sections),
        visit.createdAt,
        updatedAt,
      ],
    );
  }

  /**
   * Checks a structured note: the template is the practitioner's own, the sections fit
   * the shared schema and only use the template's section ids. Returns the plain text.
   */
  private async structuredNote(
    tx: WriteContext,
    structured: StructuredNote,
  ): Promise<{ templateId: string; sections: NonNullable<VisitSections>; text: string }> {
    const row = await tx.getOptional<NoteTemplateRow>(
      "SELECT * FROM note_templates WHERE id = ? AND owner_id = ?",
      [structured.templateId, this.env.ownerId],
    );
    if (!row) throw new WriteError("That note template no longer exists.");
    const template = toNoteTemplate(row);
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

  /** Moves a visit to another day. Only while it isn't on an invoice, never after today. */
  setVisitDate(visitId: string, visitDate: string): Promise<Visit> {
    return this.db.writeTransaction(async (tx) => {
      const visit = await this.loadVisit(tx, visitId);
      assertVisitRedatable(visit, visitDate, this.env.today());
      const now = this.env.now();
      await tx.execute("UPDATE visits SET visit_date = ?, updated_at = ? WHERE id = ?", [
        visitDate,
        now,
        visit.id,
      ]);
      return { ...visit, visitDate, updatedAt: now };
    });
  }

  /**
   * Deletes a visit saved by mistake, note and all, while it isn't on an invoice.
   * Returns it, so `restoreVisit` can put it back (Undo).
   */
  deleteVisit(visitId: string): Promise<RemovedVisit> {
    return this.db.writeTransaction(async (tx) => {
      const visit = await this.loadVisit(tx, visitId);
      assertVisitDeletable(visit);
      const items = await this.visitItemsOf(tx, visit.id);
      await tx.execute("DELETE FROM visit_items WHERE visit_id = ? AND owner_id = ?", [
        visit.id,
        this.env.ownerId,
      ]);
      await tx.execute("DELETE FROM visits WHERE id = ?", [visit.id]);
      return { ...visit, items };
    });
  }

  /**
   * Replaces a visit's items with the given list (positions 0..n-1). Only while the
   * visit isn't on an invoice. Returns the new items.
   */
  setVisitItems(visitId: string, items: readonly VisitItemDraft[]): Promise<VisitItem[]> {
    return this.db.writeTransaction(async (tx) => {
      const visit = await this.loadVisit(tx, visitId);
      assertVisitItemsEditable(visit);
      const now = this.env.now();
      const next = this.buildVisitItems(visit.id, items, now);
      await tx.execute("DELETE FROM visit_items WHERE visit_id = ? AND owner_id = ?", [
        visit.id,
        this.env.ownerId,
      ]);
      for (const item of next) await this.insertVisitItem(tx, item);
      await tx.execute("UPDATE visits SET updated_at = ? WHERE id = ?", [now, visit.id]);
      return next;
    });
  }

  /** Undo for `deleteVisit`: saves the same visit again, as it was. */
  restoreVisit(visit: Visit | RemovedVisit): Promise<Visit> {
    return this.db.writeTransaction(async (tx) => {
      const existing = await tx.getOptional<{ id: string }>(
        "SELECT id FROM visits WHERE id = ? AND owner_id = ?",
        [visit.id, this.env.ownerId],
      );
      if (existing) return visit;
      const patient = await tx.getOptional<{ id: string }>(
        "SELECT id FROM patients WHERE id = ? AND owner_id = ?",
        [visit.patientId, this.env.ownerId],
      );
      if (!patient) throw new WriteError("That patient no longer exists.");
      await this.insertVisit(tx, visit, this.env.now());
      if ("items" in visit) {
        for (const item of visit.items) await this.insertVisitItem(tx, item);
      }
      return { ...visit, invoiceId: null };
    });
  }

  /** "Add to note": appends. Refused once the visit's invoice is paid. */
  addToNote(visitId: string, text: string): Promise<Visit> {
    return this.editNote(visitId, (visit, status, now) => addToNote(visit, text, status, now));
  }

  /** "Replace note": overwrites. Refused once the visit's invoice is paid. */
  replaceNote(visitId: string, text: string): Promise<Visit> {
    return this.editNote(visitId, (visit, status, now) => replaceNote(visit, text, status, now));
  }

  /**
   * Rewrites a visit's structured note: its template and what was written in each
   * section, with the plain `note` refilled from them. Refused once the visit's
   * invoice is paid, like every note edit.
   */
  saveVisitSections(visitId: string, templateId: string, sections: NonNullable<VisitSections>) {
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<VisitRow & { invoice_status: InvoiceStatus | null }>(
        `SELECT visits.*, invoices.status AS invoice_status
         FROM visits LEFT JOIN invoices ON invoices.id = visits.invoice_id
         WHERE visits.id = ? AND visits.owner_id = ?`,
        [visitId, this.env.ownerId],
      );
      if (!row) throw new WriteError("That visit no longer exists.");
      const written = await this.structuredNote(tx, { templateId, sections });
      const next: Visit = {
        ...replaceNote(toVisit(row), written.text, row.invoice_status ?? null, this.env.now()),
        templateId: written.templateId,
        sections: written.sections,
      };
      await tx.execute(
        `UPDATE visits SET note = ?, note_edited_at = ?, template_id = ?, sections = ?, updated_at = ?
         WHERE id = ?`,
        [
          next.note,
          next.noteEditedAt,
          next.templateId,
          JSON.stringify(written.sections),
          next.updatedAt,
          next.id,
        ],
      );
      return next;
    });
  }

  private editNote(
    visitId: string,
    edit: (visit: Visit, invoiceStatus: InvoiceStatus | null, now: string) => Visit,
  ): Promise<Visit> {
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<VisitRow & { invoice_status: InvoiceStatus | null }>(
        `SELECT visits.*, invoices.status AS invoice_status
         FROM visits LEFT JOIN invoices ON invoices.id = visits.invoice_id
         WHERE visits.id = ? AND visits.owner_id = ?`,
        [visitId, this.env.ownerId],
      );
      if (!row) throw new WriteError("That visit no longer exists.");
      const next = edit(toVisit(row), row.invoice_status ?? null, this.env.now());
      await tx.execute(
        `UPDATE visits SET note = ?, note_edited_at = ?, template_id = NULL, sections = NULL, updated_at = ?
         WHERE id = ?`,
        [next.note, next.noteEditedAt, next.updatedAt, next.id],
      );
      return { ...next, templateId: null, sections: null };
    });
  }

  // Invoices (D10) -------------------------------------------------------------

  /**
   * Creates a draft invoice for a patient with the given visits on it. Tax starts off.
   * It bills the patient's newest active funding, or the patient (self-pay) without one;
   * the invoice keeps its own copy of who that is. If the patient already has a draft
   * invoice, the visits go onto the newest one instead (same rules as `setVisitOnInvoice`)
   * and that invoice is returned.
   */
  createInvoice(patientId: string, visitIds: readonly string[]): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) => {
      const patientRow = await tx.getOptional<PatientRow>(
        "SELECT * FROM patients WHERE id = ? AND owner_id = ?",
        [patientId, this.env.ownerId],
      );
      if (!patientRow) throw new WriteError("That patient no longer exists.");
      if (visitIds.length === 0)
        throw new InvoiceRuleError("Choose at least one visit to invoice.");
      const patient = toPatient(patientRow);

      // A patient with a draft already gets the visits added to it (the newest one).
      const draftRow = await tx.getOptional<InvoiceRow>(
        `SELECT * FROM invoices WHERE patient_id = ? AND owner_id = ? AND status = 'draft'
         ORDER BY number DESC LIMIT 1`,
        [patientId, this.env.ownerId],
      );
      if (draftRow) {
        const draft = toInvoice(draftRow);
        const funded = (await this.billToOf(tx, draft)).kind === "funding";
        const now = this.env.now();
        const count = await tx.getOptional<{ count: number }>(
          "SELECT COUNT(*) AS count FROM invoice_lines WHERE invoice_id = ? AND owner_id = ?",
          [draft.id, this.env.ownerId],
        );
        for (const visitId of visitIds) {
          const visit = await this.loadVisit(tx, visitId);
          await this.writeVisitInvoice(tx, addVisitToInvoice(visit, draft, now));
        }
        await this.insertVisitLines(tx, draft.id, visitIds, funded, count?.count ?? 0);
        await this.touchInvoice(tx, draft.id, now);
        return this.loadInvoice(tx, draft.id);
      }

      const invoice = await this.insertDraftInvoice(tx, patient);
      const now = this.env.now();
      for (const visitId of visitIds) {
        const visit = await this.loadVisit(tx, visitId);
        await this.writeVisitInvoice(tx, addVisitToInvoice(visit, invoice, now));
      }
      const funded = (await this.billToOf(tx, invoice)).kind === "funding";
      await this.insertVisitLines(tx, invoice.id, visitIds, funded, 0);
      return invoice;
    });
  }

  /** Puts a visit on, or takes it off, a draft invoice. */
  setVisitOnInvoice(invoiceId: string, visitId: string, included: boolean): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadInvoice(tx, invoiceId);
      const visit = await this.loadVisit(tx, visitId);
      const now = this.env.now();
      const next = included
        ? addVisitToInvoice(visit, invoice, now)
        : removeVisitFromInvoice(visit, invoice, now);
      await this.writeVisitInvoice(tx, next);
      if (included) {
        const count = await tx.getOptional<{ count: number }>(
          "SELECT COUNT(*) AS count FROM invoice_lines WHERE invoice_id = ? AND owner_id = ?",
          [invoice.id, this.env.ownerId],
        );
        const funded = (await this.billToOf(tx, invoice)).kind === "funding";
        await this.insertVisitLines(tx, invoice.id, [visit.id], funded, count?.count ?? 0);
      } else {
        const own = await this.invoiceLines(tx, invoice.id);
        for (const lineId of linesLeavingWithVisit(own, visit.id)) {
          await tx.execute("DELETE FROM invoice_lines WHERE id = ?", [lineId]);
        }
        const kept = own.filter((line) => line.visitId !== visit.id);
        for (const [index, line] of kept.entries()) {
          if (line.position !== index) {
            await tx.execute("UPDATE invoice_lines SET position = ? WHERE id = ?", [
              index,
              line.id,
            ]);
          }
        }
        // A line dated for the visit that just came off has no visit date left to point at.
        const lost = linesLosingDate(
          await this.invoiceLines(tx, invoice.id),
          visit.visitDate,
          await this.visitDates(tx, invoice.id),
        );
        for (const lineId of lost) {
          await tx.execute("UPDATE invoice_lines SET service_date = NULL WHERE id = ?", [lineId]);
        }
      }
      await this.touchInvoice(tx, invoice.id, now);
    });
  }

  /**
   * Adds a line copied from a price list item to a draft invoice. On a funded invoice
   * with visits it adds one line per visit date, each dated and with quantity 1; it
   * returns the first line added.
   */
  addLine(invoiceId: string, priceItemId: string, quantity = 1): Promise<LineItem> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      const itemRow = await tx.getOptional<PriceItemRow>(
        "SELECT * FROM price_items WHERE id = ? AND owner_id = ?",
        [priceItemId, this.env.ownerId],
      );
      if (!itemRow) throw new WriteError("That price list item no longer exists.");
      const copy = lineFromPriceItem(toPriceItem(itemRow), quantity);
      const [firstLine] = await this.insertLines(tx, invoice, copy, true);
      if (!firstLine) throw new WriteError("That line couldn't be added.");
      return firstLine;
    });
  }

  /**
   * Adds a line with its own name and price (not from the price list) to a draft
   * invoice; it has no price list link. Dated lines on funded invoices work as in
   * `addLine`. Returns the first line added.
   */
  addFreeLine(
    invoiceId: string,
    input: { name: string; unitPriceCents: number; quantity?: number },
  ): Promise<LineItem> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      const [firstLine] = await this.insertLines(tx, invoice, freeLineCopy(input), true);
      if (!firstLine) throw new WriteError("That line couldn't be added.");
      return firstLine;
    });
  }

  /**
   * Inserts the copy as a line at the end of the invoice: one dated line per visit date
   * on a funded invoice with visits (when `perDate`), else a single line.
   */
  private async insertLines(
    tx: WriteContext,
    invoice: Invoice,
    copy: { priceItemId: string | null; name: string; unitPriceCents: number; quantity: number },
    perDate: boolean,
    serviceDate?: string,
    billingMonth?: string,
  ): Promise<LineItem[]> {
    const count = await tx.getOptional<{ count: number }>(
      "SELECT COUNT(*) AS count FROM invoice_lines WHERE invoice_id = ? AND owner_id = ?",
      [invoice.id, this.env.ownerId],
    );
    const dates = perDate
      ? serviceDatesForNewLine(
          await this.billToOf(tx, invoice),
          await this.visitDates(tx, invoice.id),
        )
      : [serviceDate ?? null];
    const first = count?.count ?? 0;
    const added: LineItem[] = [];
    for (const [index, lineDate] of dates.entries()) {
      const line = lineItemSchema.parse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
        invoiceId: invoice.id,
        position: first + index,
        serviceDate: lineDate,
        ...copy,
        quantity: dates.length > 1 ? 1 : copy.quantity,
      });
      await tx.execute(
        `INSERT INTO invoice_lines (id, owner_id, invoice_id, price_item_id, visit_id, name, unit_price_cents, quantity, position, service_date, billing_month)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
        [
          line.id,
          line.ownerId,
          invoice.id,
          line.priceItemId,
          line.name,
          line.unitPriceCents,
          line.quantity,
          line.position,
          line.serviceDate ?? null,
          billingMonth ?? null,
        ],
      );
      added.push(line);
    }
    await this.touchInvoice(tx, invoice.id, this.env.now());
    return added;
  }

  /** Changes a line's quantity on a draft invoice (a whole number of at least 1). */
  setLineQuantity(lineId: string, quantity: number): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const line = await this.loadLine(tx, lineId);
      const invoice = await this.loadDraftInvoice(tx, line.invoiceId);
      // Throws a RangeError unless quantity is a whole number of at least 1.
      multiplyCents(line.unitPriceCents, quantity);
      await tx.execute("UPDATE invoice_lines SET quantity = ? WHERE id = ?", [quantity, line.id]);
      await this.touchInvoice(tx, invoice.id, this.env.now());
    });
  }

  /** Removes a line from a draft invoice; later lines move up one place. */
  removeLine(lineId: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const line = await this.loadLine(tx, lineId);
      const invoice = await this.loadDraftInvoice(tx, line.invoiceId);
      await tx.execute("DELETE FROM invoice_lines WHERE id = ?", [line.id]);
      await tx.execute(
        "UPDATE invoice_lines SET position = position - 1 WHERE invoice_id = ? AND owner_id = ? AND position > ?",
        [invoice.id, this.env.ownerId, line.position],
      );
      await this.touchInvoice(tx, invoice.id, this.env.now());
    });
  }

  /** Turns tax on (at the practice's default rate) or off for a draft invoice. */
  setTax(invoiceId: string, enabled: boolean): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      const rate = enabled ? await this.defaultTaxRate(tx) : invoice.taxRateBasisPoints;
      await tx.execute(
        "UPDATE invoices SET tax_enabled = ?, tax_rate_basis_points = ?, updated_at = ? WHERE id = ?",
        [enabled ? 1 : 0, rate, this.env.now(), invoice.id],
      );
    });
  }

  /**
   * Marks a draft invoice sent, following every rule the send screens show
   * (`sendProblems`): a line, Bill to, the profile details printed on it, and that
   * the invoice has reached the server. Refuses with the first problem's message.
   */
  sendInvoice(invoiceId: string): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadInvoice(tx, invoiceId);
      const count = await tx.getOptional<{ count: number }>(
        "SELECT COUNT(*) AS count FROM invoice_lines WHERE invoice_id = ? AND owner_id = ?",
        [invoiceId, this.env.ownerId],
      );
      const lineCount = count?.count ?? 0;
      // markSent checks the status and that there's a line, before anything else.
      const sent = markSent(invoice, lineCount, this.env.now());
      const [problem] = sendProblems({
        invoice,
        lineCount,
        profile: await this.readProfile(tx),
        pending: await this.isInvoicePending(tx, invoiceId),
        billing: {
          billTo: await this.billToOf(tx, invoice),
          lines: await this.invoiceLines(tx, invoiceId),
          visitDates: await this.visitDates(tx, invoiceId),
        },
      });
      if (problem) throw new InvoiceRuleError(problem.message);
      // The number and dates as printed today, kept from now on whatever the settings
      // later say.
      const settings = await this.readSettings(tx);
      const displayNumber = buildInvoiceNumber(
        settings.invoiceNumberFormat,
        sent.number,
        this.env.today(),
      );
      return this.writeStatus(
        tx,
        { ...sent, displayNumber, dateFormat: settings.invoiceDateFormat },
        { withNumber: true },
      );
    });
  }

  /**
   * Changes who a draft invoice is billed to: the patient (self-pay) or one of the
   * patient's current fundings. Lines left undated are dated when the invoice has just
   * one visit date.
   */
  setBillTo(
    invoiceId: string,
    choice: { kind: "patient" } | { kind: "funding"; patientFundingId: string },
  ): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      const patientRow = await tx.getOptional<PatientRow>(
        "SELECT * FROM patients WHERE id = ? AND owner_id = ?",
        [invoice.patientId, this.env.ownerId],
      );
      if (!patientRow) throw new WriteError("That patient no longer exists.");
      const patient = toPatient(patientRow);
      let billTo: InvoiceBillTo;
      if (choice.kind === "patient") {
        billTo = billToFor({ patient, funding: null, type: null });
      } else {
        const funding = (await this.readFundings(tx, invoice.patientId)).find(
          (candidate) => candidate.id === choice.patientFundingId,
        );
        const type = (await this.readFundingTypes(tx)).find(
          (candidate) => candidate.id === funding?.fundingTypeId,
        );
        if (!funding || !type || !isFundingActive(funding, this.env.today())) {
          throw new InvoiceRuleError("Pick one of this patient's current fundings.");
        }
        billTo = billToFor({ patient, funding, type });
      }
      const now = this.env.now();
      await this.writeBillTo(tx, invoice.id, billTo, now);
      const visitDates = await this.visitDates(tx, invoice.id);
      const undated = linesToAutoDate(await this.invoiceLines(tx, invoice.id), visitDates);
      for (const lineId of billTo.kind === "funding" ? undated : []) {
        await tx.execute("UPDATE invoice_lines SET service_date = ? WHERE id = ?", [
          visitDates[0] ?? null,
          lineId,
        ]);
      }
      return this.loadInvoice(tx, invoice.id);
    });
  }

  /** Fills in one of a funded draft invoice's details (e.g. a missing billing number). */
  setBillToDetail(invoiceId: string, detailId: string, value: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      const billTo = await this.billToOf(tx, invoice);
      if (billTo.kind !== "funding" || !billTo.details.some((detail) => detail.id === detailId)) {
        throw new InvoiceRuleError("That detail isn't on this invoice.");
      }
      const details = billTo.details.map((detail) =>
        detail.id === detailId ? { ...detail, value: value.trim() } : detail,
      );
      await tx.execute("UPDATE invoices SET bill_to_details = ?, updated_at = ? WHERE id = ?", [
        JSON.stringify(details),
        this.env.now(),
        invoice.id,
      ]);
    });
  }

  /** Sets the address on a self-pay draft invoice, and keeps it on the patient for next time. */
  setSelfPayAddress(invoiceId: string, address: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadDraftInvoice(tx, invoiceId);
      if ((await this.billToOf(tx, invoice)).kind !== "patient") {
        throw new InvoiceRuleError("Only a self-pay invoice has the patient's address.");
      }
      const text = address.trim().slice(0, 500);
      const now = this.env.now();
      await tx.execute("UPDATE invoices SET bill_to_address = ?, updated_at = ? WHERE id = ?", [
        text,
        now,
        invoice.id,
      ]);
      await tx.execute(
        "UPDATE patients SET billing_address = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
        [text, now, invoice.patientId, this.env.ownerId],
      );
    });
  }

  /** Dates a line on a draft invoice with one of the invoice's visit dates, or clears it. */
  setLineServiceDate(lineId: string, serviceDate: string | null): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const line = await this.loadLine(tx, lineId);
      const invoice = await this.loadDraftInvoice(tx, line.invoiceId);
      if (serviceDate !== null && !(await this.visitDates(tx, invoice.id)).includes(serviceDate)) {
        throw new InvoiceRuleError("Pick one of this invoice's visit dates.");
      }
      await tx.execute("UPDATE invoice_lines SET service_date = ? WHERE id = ?", [
        serviceDate,
        line.id,
      ]);
      await this.touchInvoice(tx, invoice.id, this.env.now());
    });
  }

  recordPayment(invoiceId: string): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) =>
      this.writeStatus(tx, markPaid(await this.loadInvoice(tx, invoiceId), this.env.now())),
    );
  }

  undoPayment(invoiceId: string): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) =>
      this.writeStatus(tx, undoPaid(await this.loadInvoice(tx, invoiceId), this.env.now())),
    );
  }

  /**
   * Cancels a sent invoice. It keeps its number, gets a copy of its visit dates and
   * lets go of its visits, which go back to Ready to invoice. One write: the new
   * status first, then the release of each visit, so they upload in that order.
   */
  cancelInvoice(invoiceId: string): Promise<Invoice> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadInvoice(tx, invoiceId);
      const now = this.env.now();
      const rows = await tx.getAll<VisitRow>(
        "SELECT * FROM visits WHERE invoice_id = ? AND owner_id = ?",
        [invoiceId, this.env.ownerId],
      );
      const visits = rows.map(toVisit);
      const cancelled = await this.writeStatus(
        tx,
        markCancelled(
          invoice,
          visits.map((visit) => visit.visitDate),
          now,
        ),
      );
      for (const visit of visits) {
        await this.writeVisitInvoice(tx, { ...visit, invoiceId: null, updatedAt: now });
      }
      return cancelled;
    });
  }

  /**
   * Deletes a draft invoice, in one transaction: its visits go back to Ready to invoice,
   * its lines go, then the invoice, and, only if its number was the highest and the starting
   * number isn't already higher, the starting number is raised to its number + 1 so the
   * number is never reused. Anything not a draft is refused.
   * (Upload: the invoice's create, if still queued, is an earlier transaction and goes
   * first; this one's visit, line and invoice deletes follow, so the server never keeps
   * a half-made invoice.)
   */
  deleteDraftInvoice(invoiceId: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const invoice = await this.loadInvoice(tx, invoiceId);
      if (invoice.status !== "draft") {
        throw new InvoiceRuleError("Only a draft invoice can be deleted.");
      }
      const now = this.env.now();
      await tx.execute(
        "UPDATE visits SET invoice_id = NULL, updated_at = ? WHERE invoice_id = ? AND owner_id = ?",
        [now, invoice.id, this.env.ownerId],
      );
      await tx.execute("DELETE FROM invoice_lines WHERE invoice_id = ? AND owner_id = ?", [
        invoice.id,
        this.env.ownerId,
      ]);
      await tx.execute("DELETE FROM invoices WHERE id = ? AND owner_id = ?", [
        invoice.id,
        this.env.ownerId,
      ]);
      // Only the highest number needs holding back; a lower one is below the next number anyway.
      const highest = await tx.getOptional<{ number: number | null }>(
        "SELECT MAX(number) AS number FROM invoices WHERE owner_id = ?",
        [this.env.ownerId],
      );
      if (highest?.number != null && highest.number > invoice.number) return;
      const settings = await this.readSettings(tx);
      const floor = invoice.number + 1;
      if (floor <= settings.invoiceNumberStart) return;
      const format = settings.invoiceNumberFormat;
      const exists = await tx.getOptional<{ id: string }>(
        "SELECT id FROM practice_settings WHERE owner_id = ? LIMIT 1",
        [this.env.ownerId],
      );
      // Without a saved row, create one the way a first save does: every column, at its default.
      await this.upsertOwnRow(
        tx,
        "practice_settings",
        exists
          ? { invoice_number_start: floor, updated_at: now }
          : {
              default_tax_rate_basis_points: settings.defaultTaxRateBasisPoints,
              invoice_number_prefix: format.prefix,
              invoice_number_order: format.order.join(","),
              invoice_number_show_prefix: format.shown.prefix ? 1 : 0,
              invoice_number_show_year: format.shown.year ? 1 : 0,
              invoice_number_show_month: format.shown.month ? 1 : 0,
              invoice_number_separator: format.separator,
              invoice_number_digits: format.digits,
              invoice_number_start: floor,
              updated_at: now,
            },
      );
    });
  }

  /** A new draft invoice for the patient: next number, Bill to snapshot, tax off. */
  private async insertDraftInvoice(tx: WriteContext, patient: Patient): Promise<Invoice> {
    const patientId = patient.id;
    const highest = await tx.getOptional<{ number: number | null }>(
      "SELECT MAX(number) AS number FROM invoices WHERE owner_id = ?",
      [this.env.ownerId],
    );
    const billTo = defaultBillTo({
      patient,
      fundings: await this.readFundings(tx, patientId),
      types: await this.readFundingTypes(tx),
      today: this.env.today(),
    });
    const patientDetails = invoicePatientDetails(patient);
    const now = this.env.now();
    const invoice = invoiceSchema.parse({
      id: this.env.newId(),
      ownerId: this.env.ownerId,
      patientId,
      number: nextInvoiceNumber(
        highest?.number ? [{ number: highest.number }] : [],
        (await this.readSettings(tx)).invoiceNumberStart,
      ),
      displayNumber: null,
      dateFormat: null,
      status: "draft",
      taxEnabled: false,
      taxRateBasisPoints: await this.defaultTaxRate(tx),
      sentAt: null,
      paidAt: null,
      cancelledAt: null,
      cancelledVisitDates: null,
      billTo,
      patientDetails,
      createdAt: now,
      updatedAt: now,
    });
    // The uploader reads the bill-to and patient_details columns from this one INSERT (see create_invoice).
    await tx.execute(
      `INSERT INTO invoices (id, owner_id, patient_id, number, status, tax_enabled, tax_rate_basis_points, sent_at, paid_at,
           bill_to_kind, bill_to_name, bill_to_address, bill_to_funding_name, patient_funding_id, bill_to_details,
           patient_details, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'draft', 0, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        invoice.id,
        invoice.ownerId,
        patientId,
        invoice.number,
        invoice.taxRateBasisPoints,
        ...billToColumns(billTo),
        JSON.stringify(patientDetails),
        now,
        now,
      ],
    );
    return invoice;
  }

  /** The patient's newest draft invoice, if they have one. */
  private async newestDraft(tx: WriteContext, patientId: string): Promise<Invoice | null> {
    const row = await tx.getOptional<InvoiceRow>(
      `SELECT * FROM invoices WHERE patient_id = ? AND owner_id = ? AND status = 'draft'
       ORDER BY number DESC LIMIT 1`,
      [patientId, this.env.ownerId],
    );
    return row ? toInvoice(row) : null;
  }

  // Practice profile, note templates and the monthly run ------------------------

  /**
   * Saves the practice profile choices (kind of practice, words, patient fields,
   * payers, how often it invoices, the draft day). The tax and invoice number
   * settings are left as they are.
   */
  async saveProfileSettings(input: ProfileSettingsInput): Promise<PracticeSettings> {
    return this.db.writeTransaction((tx) => this.writeProfileSettings(tx, input, null));
  }

  /**
   * Saves the profile choices like `saveProfileSettings`, marks the practice as set up
   * and, if it has no note templates yet, adds its profile's built-in ones.
   */
  async completeOnboarding(input: ProfileSettingsInput): Promise<PracticeSettings> {
    return this.db.writeTransaction(async (tx) => {
      const now = this.env.now();
      const settings = await this.writeProfileSettings(tx, input, now);
      const existing = await tx.getOptional<{ count: number }>(
        "SELECT COUNT(*) AS count FROM note_templates WHERE owner_id = ?",
        [this.env.ownerId],
      );
      if (!existing?.count) {
        for (const template of BUILT_IN_TEMPLATES) {
          await this.insertNoteTemplate(
            tx,
            {
              ...template,
              sections: template.sections,
              id: this.env.newId(),
            },
            template.position,
          );
        }
      }
      return settings;
    });
  }

  /**
   * Values filled in for a practice field take its current name and invoice switch;
   * draft invoices refresh their copied patient details, sent ones keep theirs.
   */
  private async followPracticeFields(
    tx: WriteContext,
    settings: PracticeSettings,
    now: string,
  ): Promise<void> {
    const rows = await tx.getAll<PatientRow>("SELECT * FROM patients WHERE owner_id = ?", [
      this.env.ownerId,
    ]);
    for (const row of rows) {
      const patient = toPatient(row);
      const customDetails = followPracticeFields(patient.customDetails, settings.customFields);
      const json = serializePatientCustomDetails(customDetails);
      if (json === serializePatientCustomDetails(patient.customDetails)) continue;
      await tx.execute("UPDATE patients SET custom_details = ?, updated_at = ? WHERE id = ?", [
        json,
        now,
        patient.id,
      ]);
      const details = JSON.stringify(invoicePatientDetails({ ...patient, customDetails }));
      await tx.execute(
        `UPDATE invoices SET patient_details = ?, updated_at = ?
         WHERE patient_id = ? AND owner_id = ? AND status = 'draft'
           AND patient_details IS NOT ?`,
        [details, now, patient.id, this.env.ownerId, details],
      );
    }
  }

  private async writeProfileSettings(
    tx: WriteContext,
    input: ProfileSettingsInput,
    onboardedAt: string | null,
  ): Promise<PracticeSettings> {
    const current = await this.readSettings(tx);
    const now = this.env.now();
    const parsed = practiceSettingsSchema.safeParse({
      ...current,
      ...input,
      onboardedAt: onboardedAt ?? current.onboardedAt,
      updatedAt: now,
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      throw new WriteError(
        field === "draftDay"
          ? "Choose a draft day from 1 to 28."
          : field === "billingPayers"
            ? "Choose between one and four different payers."
            : field === "patientFieldGroups"
              ? "Choose each patient field only once."
              : field === "customFields"
                ? "Give each of your own fields its own name."
                : field === "customPersonTerm"
                  ? "Type a word of up to 30 letters for one person and for more than one."
                  : "Choose one of the listed options.",
      );
    }
    const settings = parsed.data;
    if (input.customFields !== undefined) await this.followPracticeFields(tx, settings, now);
    await this.upsertOwnRow(tx, "practice_settings", {
      person_term: settings.personTerm,
      person_term_singular: settings.customPersonTerm?.singular ?? null,
      person_term_plural: settings.customPersonTerm?.plural ?? null,
      patient_field_groups:
        settings.patientFieldGroups === null ? null : JSON.stringify(settings.patientFieldGroups),
      custom_fields: JSON.stringify(
        settings.customFields.map((field) => ({
          id: field.id,
          label: field.label,
          show_on_invoice: field.showOnInvoice,
        })),
      ),
      billing_payers: JSON.stringify(settings.billingPayers),
      invoice_frequency: settings.invoiceFrequency,
      draft_day: settings.draftDay,
      ...(onboardedAt === null ? {} : { onboarded_at: onboardedAt }),
      updated_at: now,
    });
    return settings;
  }

  /**
   * Adds a note template (no `id`) or changes one. Making it the default clears the
   * default from the others, since there can be only one. Archived templates can't be
   * the default; restore one first.
   */
  async saveNoteTemplate(input: NoteTemplateInput): Promise<NoteTemplate> {
    return this.db.writeTransaction(async (tx) => {
      const now = this.env.now();
      let saved: NoteTemplate;
      if (input.id === undefined) {
        const last = await tx.getOptional<{ position: number | null }>(
          "SELECT MAX(position) AS position FROM note_templates WHERE owner_id = ?",
          [this.env.ownerId],
        );
        saved = await this.insertNoteTemplate(
          tx,
          { ...input, id: this.env.newId() },
          last?.position == null ? 0 : last.position + 1,
        );
      } else {
        const row = await tx.getOptional<NoteTemplateRow>(
          "SELECT * FROM note_templates WHERE id = ? AND owner_id = ?",
          [input.id, this.env.ownerId],
        );
        if (!row) throw new WriteError("That note template no longer exists.");
        const current = toNoteTemplate(row);
        const next = checkedNoteTemplate({
          ...current,
          name: input.name,
          description: input.description,
          sections: [...input.sections],
          isDefault: input.isDefault,
          updatedAt: now,
        });
        if (next.isDefault && next.archivedAt !== null) {
          throw new WriteError("Restore this template before making it the default.");
        }
        if (next.isDefault) await this.clearDefaultTemplate(tx, next.id, now);
        await tx.execute(
          `UPDATE note_templates SET name = ?, description = ?, sections = ?, is_default = ?, updated_at = ?
           WHERE id = ? AND owner_id = ?`,
          [
            next.name,
            next.description,
            JSON.stringify(next.sections),
            next.isDefault ? 1 : 0,
            now,
            next.id,
            this.env.ownerId,
          ],
        );
        saved = next;
      }
      return saved;
    });
  }

  /** Archives a template (it stays on the notes written from it). Never deleted. */
  archiveNoteTemplate(id: string): Promise<NoteTemplate> {
    return this.db.writeTransaction(async (tx) => {
      const current = await this.loadNoteTemplate(tx, id);
      const now = this.env.now();
      // An archived template can't stay the default (the server allows one live default).
      await tx.execute(
        `UPDATE note_templates SET archived_at = ?, is_default = 0, updated_at = ?
         WHERE id = ? AND owner_id = ?`,
        [now, now, id, this.env.ownerId],
      );
      return { ...current, isDefault: false, archivedAt: now, updatedAt: now };
    });
  }

  /** Undo for `archiveNoteTemplate`. It isn't the default again; make it so if wanted. */
  restoreNoteTemplate(id: string): Promise<NoteTemplate> {
    return this.db.writeTransaction(async (tx) => {
      const current = await this.loadNoteTemplate(tx, id);
      const now = this.env.now();
      await tx.execute(
        "UPDATE note_templates SET archived_at = NULL, updated_at = ? WHERE id = ? AND owner_id = ?",
        [now, id, this.env.ownerId],
      );
      return { ...current, archivedAt: null, updatedAt: now };
    });
  }

  /** Moves a template to a place in the list (0 is first; past the end means last). */
  moveNoteTemplate(id: string, position: number): Promise<NoteTemplate[]> {
    return this.db.writeTransaction(async (tx) => {
      await this.loadNoteTemplate(tx, id);
      if (!Number.isInteger(position) || position < 0) {
        throw new WriteError("Choose a place in the list.");
      }
      const rows = await tx.getAll<NoteTemplateRow>(
        "SELECT * FROM note_templates WHERE owner_id = ? ORDER BY position, created_at, id",
        [this.env.ownerId],
      );
      const templates = rows.map(toNoteTemplate);
      const moving = templates.find((template) => template.id === id);
      if (!moving) throw new WriteError("That note template no longer exists.");
      const others = templates.filter((template) => template.id !== id);
      others.splice(Math.min(position, others.length), 0, moving);
      const now = this.env.now();
      const result: NoteTemplate[] = [];
      for (const [index, template] of others.entries()) {
        if (template.position === index) {
          result.push(template);
          continue;
        }
        await tx.execute(
          "UPDATE note_templates SET position = ?, updated_at = ? WHERE id = ? AND owner_id = ?",
          [index, now, template.id, this.env.ownerId],
        );
        result.push({ ...template, position: index, updatedAt: now });
      }
      return result;
    });
  }

  private async loadNoteTemplate(tx: WriteContext, id: string): Promise<NoteTemplate> {
    const row = await tx.getOptional<NoteTemplateRow>(
      "SELECT * FROM note_templates WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That note template no longer exists.");
    return toNoteTemplate(row);
  }

  private async clearDefaultTemplate(tx: WriteContext, exceptId: string, now: string) {
    await tx.execute(
      `UPDATE note_templates SET is_default = 0, updated_at = ?
       WHERE owner_id = ? AND id <> ? AND is_default = 1`,
      [now, this.env.ownerId, exceptId],
    );
  }

  private async insertNoteTemplate(
    tx: WriteContext,
    input: {
      id: string;
      name: string;
      description: string;
      sections: readonly NoteTemplateSection[];
      isDefault: boolean;
    },
    position: number,
  ): Promise<NoteTemplate> {
    const now = this.env.now();
    const template = checkedNoteTemplate({
      id: input.id,
      ownerId: this.env.ownerId,
      name: input.name,
      description: input.description,
      sections: [...input.sections],
      isDefault: input.isDefault,
      position,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    if (template.isDefault) await this.clearDefaultTemplate(tx, template.id, now);
    await tx.execute(
      `INSERT INTO note_templates (id, owner_id, name, description, sections, is_default, position, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        template.id,
        template.ownerId,
        template.name,
        template.description,
        JSON.stringify(template.sections),
        template.isDefault ? 1 : 0,
        template.position,
        now,
        now,
      ],
    );
    return template;
  }

  /**
   * Care homes: adds last month's charge to a draft invoice for each person with a
   * monthly rate, if the practice invoices monthly and today has reached its draft day.
   * The line is the rate prorated for the days they stayed (none, no line). A person with
   * an open draft gets the line on their newest draft. The line is marked with its
   * month (`billing_month`), and anyone whose invoice (not cancelled) already has a line
   * for that month is skipped, so running it again adds nothing, even if the line's name
   * would now read differently. A cancelled invoice voids its charge, so that month is
   * billed again on the next run.
   * Nothing is sent. Returns the invoices it added a line to.
   */
  runMonthlyInvoices(): Promise<Invoice[]> {
    return this.db.writeTransaction(async (tx) => {
      const settings = await this.readSettings(tx);
      if (settings.invoiceFrequency !== "monthly") return [];
      const month = billingMonthFor(this.env.today(), settings.draftDay);
      if (!month) return [];
      const rows = await tx.getAll<PatientRow>(
        "SELECT * FROM patients WHERE owner_id = ? ORDER BY full_name COLLATE NOCASE, id",
        [this.env.ownerId],
      );
      const touched: Invoice[] = [];
      for (const row of rows) {
        const patient = readable([row], toPatient)[0];
        const rateCents = patient?.profileDetails.monthlyRateCents;
        if (!patient || rateCents === undefined || rateCents === 0) continue;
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
        const billingMonth = `${month.year}-${String(month.month).padStart(2, "0")}`;
        const done = await tx.getOptional<{ id: string }>(
          `SELECT invoice_lines.id AS id FROM invoice_lines
           JOIN invoices ON invoices.id = invoice_lines.invoice_id
           WHERE invoices.patient_id = ? AND invoices.owner_id = ?
             AND invoices.status <> 'cancelled' AND invoice_lines.billing_month = ?
           LIMIT 1`,
          [patient.id, this.env.ownerId, billingMonth],
        );
        if (done) continue;
        const invoice =
          (await this.newestDraft(tx, patient.id)) ?? (await this.insertDraftInvoice(tx, patient));
        // A funded invoice needs a date on every line: the last day of the stay in the month.
        const funded = (await this.billToOf(tx, invoice)).kind === "funding";
        const lastDay =
          stay.dischargedOn !== undefined && stay.dischargedOn < month.end
            ? stay.dischargedOn
            : month.end;
        await this.insertLines(
          tx,
          invoice,
          { ...line, priceItemId: null },
          false,
          funded ? lastDay : undefined,
          billingMonth,
        );
        touched.push(await this.loadInvoice(tx, invoice.id));
      }
      return touched;
    });
  }

  // Helpers for invoice writes ---------------------------------------------------

  private async loadInvoice(tx: WriteContext, id: string): Promise<Invoice> {
    const row = await tx.getOptional<InvoiceRow>(
      "SELECT * FROM invoices WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That invoice no longer exists.");
    return toInvoice(row);
  }

  private async loadDraftInvoice(tx: WriteContext, id: string): Promise<Invoice> {
    const invoice = await this.loadInvoice(tx, id);
    if (invoiceLocks(invoice.status).lineItems) {
      throw new InvoiceRuleError("This invoice has been sent and can't be changed.");
    }
    return invoice;
  }

  /** The invoice's Bill to; an invoice with none (or a blank self-pay name) bills its patient. */
  private async billToOf(tx: WriteContext, invoice: Invoice): Promise<InvoiceBillTo> {
    const row = await tx.getOptional<PatientRow>(
      "SELECT * FROM patients WHERE id = ? AND owner_id = ?",
      [invoice.patientId, this.env.ownerId],
    );
    return resolvedBillTo(invoice, row ? toPatient(row) : null);
  }

  private async invoiceLines(tx: WriteContext, invoiceId: string): Promise<LineItem[]> {
    const rows = await tx.getAll<InvoiceLineRow>(
      "SELECT * FROM invoice_lines WHERE invoice_id = ? AND owner_id = ? ORDER BY position",
      [invoiceId, this.env.ownerId],
    );
    return rows.map(toLineItem);
  }

  /** The dates of the visits on an invoice, oldest first. */
  private async visitDates(tx: WriteContext, invoiceId: string): Promise<string[]> {
    const rows = await tx.getAll<{ visit_date: string }>(
      "SELECT visit_date FROM visits WHERE invoice_id = ? AND owner_id = ? ORDER BY visit_date",
      [invoiceId, this.env.ownerId],
    );
    return rows.map((row) => row.visit_date);
  }

  /** A patient's fundings; one that can't be read is left out rather than blocking the write. */
  private async readFundings(tx: WriteContext, patientId: string) {
    const rows = await tx.getAll<PatientFundingRow>(
      "SELECT * FROM patient_fundings WHERE patient_id = ? AND owner_id = ?",
      [patientId, this.env.ownerId],
    );
    return readable(rows, toPatientFunding);
  }

  private async readFundingTypes(tx: WriteContext) {
    const rows = await tx.getAll<FundingTypeRow>("SELECT * FROM funding_types WHERE owner_id = ?", [
      this.env.ownerId,
    ]);
    return readable(rows, toFundingType);
  }

  private async writeBillTo(
    tx: WriteContext,
    invoiceId: string,
    billTo: InvoiceBillTo,
    now: string,
  ): Promise<void> {
    await tx.execute(
      `UPDATE invoices SET bill_to_kind = ?, bill_to_name = ?, bill_to_address = ?, bill_to_funding_name = ?,
         patient_funding_id = ?, bill_to_details = ?, updated_at = ? WHERE id = ?`,
      [...billToColumns(billTo), now, invoiceId],
    );
  }

  private async loadVisit(tx: WriteContext, id: string): Promise<Visit> {
    const row = await tx.getOptional<VisitRow>(
      "SELECT * FROM visits WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That visit no longer exists.");
    return toVisit(row);
  }

  private buildVisitItems(
    visitId: string,
    items: readonly VisitItemDraft[],
    now: string,
  ): VisitItem[] {
    return items.map((item, position) => {
      const parsed = visitItemSchema.safeParse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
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

  private async insertVisitItem(tx: WriteContext, item: VisitItem): Promise<void> {
    await tx.execute(
      `INSERT INTO visit_items (id, owner_id, visit_id, price_item_id, name, unit_price_cents, quantity, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        this.env.ownerId,
        item.visitId,
        item.priceItemId,
        item.name,
        item.unitPriceCents,
        item.quantity,
        item.position,
        item.createdAt,
      ],
    );
  }

  private async visitItemsOf(tx: WriteContext, visitId: string): Promise<VisitItem[]> {
    const rows = await tx.getAll<VisitItemRow>(
      "SELECT * FROM visit_items WHERE visit_id = ? AND owner_id = ? ORDER BY position",
      [visitId, this.env.ownerId],
    );
    return rows.map(toVisitItem);
  }

  /** Copies the visits' items onto the invoice as lines, after `firstPosition`. */
  private async insertVisitLines(
    tx: WriteContext,
    invoiceId: string,
    visitIds: readonly string[],
    funded: boolean,
    firstPosition: number,
  ): Promise<void> {
    const visits: Visit[] = [];
    const items: VisitItem[] = [];
    for (const id of visitIds) {
      visits.push(await this.loadVisit(tx, id));
      items.push(...(await this.visitItemsOf(tx, id)));
    }
    for (const copy of linesFromVisitItems({ visits, items, funded, firstPosition })) {
      const line = lineItemSchema.parse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
        invoiceId,
        ...copy,
      });
      await tx.execute(
        `INSERT INTO invoice_lines (id, owner_id, invoice_id, price_item_id, visit_id, name, unit_price_cents, quantity, position, service_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          line.id,
          line.ownerId,
          invoiceId,
          line.priceItemId,
          line.visitId ?? null,
          line.name,
          line.unitPriceCents,
          line.quantity,
          line.position,
          line.serviceDate ?? null,
        ],
      );
    }
  }

  private async loadLine(tx: WriteContext, id: string): Promise<LineItem> {
    const row = await tx.getOptional<InvoiceLineRow>(
      "SELECT * FROM invoice_lines WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That line no longer exists.");
    return toLineItem(row);
  }

  /** This practitioner's profile, or the defaults (nothing shown) before they've saved one. */
  private async readProfile(tx: WriteContext): Promise<Profile> {
    const row = await tx.getOptional<ProfileRow>("SELECT * FROM profiles WHERE owner_id = ?", [
      this.env.ownerId,
    ]);
    return toProfile(row ?? undefined, this.env.ownerId, this.env.now());
  }

  /**
   * Whether the invoice's creation is still in PowerSync's upload queue, read in the
   * same transaction as the send so it can't change in between.
   */
  private async isInvoicePending(tx: WriteContext, invoiceId: string): Promise<boolean> {
    const pending = await tx.getAll<{ id: unknown }>(PENDING_INVOICES_QUERY);
    return pending.some((row) => row.id === invoiceId);
  }

  /** This practitioner's settings, or the defaults before they've saved any. */
  private async readSettings(tx: WriteContext): Promise<PracticeSettings> {
    const row = await tx.getOptional<PracticeSettingsRow>(
      "SELECT * FROM practice_settings WHERE owner_id = ?",
      [this.env.ownerId],
    );
    return toSettings(row ?? undefined, this.env.ownerId, this.env.now());
  }

  private async defaultTaxRate(tx: WriteContext): Promise<number> {
    const settings = await tx.getOptional<{ rate: number | null }>(
      "SELECT default_tax_rate_basis_points AS rate FROM practice_settings WHERE owner_id = ?",
      [this.env.ownerId],
    );
    return settings?.rate ?? 0;
  }

  private async writeVisitInvoice(tx: WriteContext, visit: Visit): Promise<void> {
    await tx.execute("UPDATE visits SET invoice_id = ?, updated_at = ? WHERE id = ?", [
      visit.invoiceId,
      visit.updatedAt,
      visit.id,
    ]);
  }

  private async touchInvoice(tx: WriteContext, id: string, now: string): Promise<void> {
    await tx.execute("UPDATE invoices SET updated_at = ? WHERE id = ?", [now, id]);
  }

  /**
   * Writes a status change. Only sending writes the number (`withNumber`), in the
   * same change as the status: the server fixes it from then on, so no later change
   * may carry it, even unchanged (a copy here may not have it yet).
   */
  private async writeStatus(
    tx: WriteContext,
    invoice: Invoice,
    { withNumber = false }: { withNumber?: boolean } = {},
  ): Promise<Invoice> {
    const cancelledVisitDates =
      invoice.cancelledVisitDates === null ? null : JSON.stringify(invoice.cancelledVisitDates);
    await tx.execute(
      `UPDATE invoices SET status = ?, sent_at = ?, paid_at = ?, cancelled_at = ?,
         cancelled_visit_dates = ?,${withNumber ? " display_number = ?, date_format = ?," : ""} updated_at = ?
       WHERE id = ?`,
      [
        invoice.status,
        invoice.sentAt,
        invoice.paidAt,
        invoice.cancelledAt,
        cancelledVisitDates,
        ...(withNumber ? [invoice.displayNumber ?? null, invoice.dateFormat ?? null] : []),
        invoice.updatedAt,
        invoice.id,
      ],
    );
    return invoice;
  }

  // Funding types and patient fundings (F10) ------------------------------------------

  /**
   * Saves a funding type: a new one without an `id`, otherwise that one. Draft invoices
   * billed through any funding of this type take the new recipient and detail labels;
   * sent invoices are left as they were.
   */
  async saveFundingType(input: FundingTypeDraft & { id?: string }): Promise<FundingType> {
    const draft: FundingTypeDraft = {
      name: input.name.trim(),
      recipientName: input.recipientName.trim(),
      recipientAddress: input.recipientAddress.trim(),
      details: input.details.map((detail) => ({ ...detail, label: detail.label.trim() })),
    };
    const [firstError] = fundingTypeErrors(draft);
    if (firstError) throw new FundingRuleError(firstError.message);
    return this.db.writeTransaction(async (tx) => {
      const now = this.env.now();
      const details = JSON.stringify(
        draft.details.map((detail) => ({
          id: detail.id,
          label: detail.label,
          kind: detail.kind,
          show_on_invoice: detail.showOnInvoice,
        })),
      );
      let type: FundingType;
      if (input.id === undefined) {
        type = checkedFundingType({
          ...draft,
          id: this.env.newId(),
          ownerId: this.env.ownerId,
          createdAt: now,
          updatedAt: now,
        });
        await tx.execute(
          `INSERT INTO funding_types (id, owner_id, name, recipient_name, recipient_address, details, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            type.id,
            type.ownerId,
            type.name,
            type.recipientName,
            type.recipientAddress,
            details,
            now,
            now,
          ],
        );
        return type;
      }
      const existing = await this.loadFundingType(tx, input.id);
      type = checkedFundingType({ ...existing, ...draft, updatedAt: now });
      await tx.execute(
        `UPDATE funding_types SET name = ?, recipient_name = ?, recipient_address = ?, details = ?, updated_at = ?
         WHERE id = ?`,
        [type.name, type.recipientName, type.recipientAddress, details, now, type.id],
      );
      const rows = await tx.getAll<PatientFundingRow>(
        "SELECT * FROM patient_fundings WHERE funding_type_id = ? AND owner_id = ?",
        [type.id, this.env.ownerId],
      );
      for (const funding of rows.map(toPatientFunding)) {
        await this.refreshDraftInvoices(tx, type, funding, now);
      }
      return type;
    });
  }

  /**
   * Deletes a funding type nobody is currently billed through. Its ended fundings lose
   * their link to it (the local database has no foreign keys, so that's done here);
   * invoices keep their own copy of the details.
   */
  deleteFundingType(id: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      await this.loadFundingType(tx, id);
      const rows = await tx.getAll<PatientFundingRow>(
        "SELECT * FROM patient_fundings WHERE funding_type_id = ? AND owner_id = ?",
        [id, this.env.ownerId],
      );
      if (fundingTypeUsage(id, rows.map(toPatientFunding), this.env.today()) > 0) {
        throw new FundingRuleError("Move this type's patients to another type before deleting it.");
      }
      await tx.execute(
        "UPDATE patient_fundings SET funding_type_id = NULL, updated_at = ? WHERE funding_type_id = ? AND owner_id = ?",
        [this.env.now(), id, this.env.ownerId],
      );
      await tx.execute("DELETE FROM funding_types WHERE id = ?", [id]);
    });
  }

  /** Starts a funding for a patient. Every detail shown on invoices needs a value. */
  async addPatientFunding(input: {
    patientId: string;
    fundingTypeId: string;
    detailValues: Record<string, string>;
    periodStart: string | null;
    periodEnd: string | null;
  }): Promise<PatientFunding> {
    return this.db.writeTransaction(async (tx) => {
      const patient = await tx.getOptional<{ id: string }>(
        "SELECT id FROM patients WHERE id = ? AND owner_id = ?",
        [input.patientId, this.env.ownerId],
      );
      if (!patient) throw new WriteError("That patient no longer exists.");
      const type = await this.loadFundingType(tx, input.fundingTypeId);
      const detailValues = this.checkedFundingValues(type, input);
      const now = this.env.now();
      const funding = patientFundingSchema.parse({
        id: this.env.newId(),
        ownerId: this.env.ownerId,
        patientId: input.patientId,
        fundingTypeId: type.id,
        detailValues,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        endedOn: null,
        createdAt: now,
        updatedAt: now,
      });
      await tx.execute(
        `INSERT INTO patient_fundings (id, owner_id, patient_id, funding_type_id, detail_values, period_start, period_end, ended_on, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [
          funding.id,
          funding.ownerId,
          funding.patientId,
          type.id,
          JSON.stringify(detailValues),
          funding.periodStart,
          funding.periodEnd,
          now,
          now,
        ],
      );
      return funding;
    });
  }

  /** Changes a funding's values and period. Draft invoices billed through it take the new values. */
  updatePatientFunding(
    id: string,
    input: {
      detailValues: Record<string, string>;
      periodStart: string | null;
      periodEnd: string | null;
    },
  ): Promise<PatientFunding> {
    return this.db.writeTransaction(async (tx) => {
      const existing = await this.loadPatientFunding(tx, id);
      const type = await this.loadFundingType(tx, existing.fundingTypeId ?? "");
      const detailValues = this.checkedFundingValues(type, input);
      const now = this.env.now();
      const funding = patientFundingSchema.parse({
        ...existing,
        detailValues,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        updatedAt: now,
      });
      await tx.execute(
        "UPDATE patient_fundings SET detail_values = ?, period_start = ?, period_end = ?, updated_at = ? WHERE id = ?",
        [JSON.stringify(detailValues), funding.periodStart, funding.periodEnd, now, id],
      );
      await this.refreshDraftInvoices(tx, type, funding, now);
      return funding;
    });
  }

  /** Ends a funding today. New invoices stop using it; invoices already made keep it. */
  endPatientFunding(id: string): Promise<PatientFunding> {
    return this.setFundingEnded(id, this.env.today());
  }

  /** Takes back "End funding". */
  undoEndPatientFunding(id: string): Promise<PatientFunding> {
    return this.setFundingEnded(id, null);
  }

  private setFundingEnded(id: string, endedOn: string | null): Promise<PatientFunding> {
    return this.db.writeTransaction(async (tx) => {
      const existing = await this.loadPatientFunding(tx, id);
      const now = this.env.now();
      await tx.execute("UPDATE patient_fundings SET ended_on = ?, updated_at = ? WHERE id = ?", [
        endedOn,
        now,
        id,
      ]);
      return { ...existing, endedOn, updatedAt: now };
    });
  }

  private async loadFundingType(tx: WriteContext, id: string): Promise<FundingType> {
    const row = await tx.getOptional<FundingTypeRow>(
      "SELECT * FROM funding_types WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That funding type no longer exists.");
    return toFundingType(row);
  }

  private async loadPatientFunding(tx: WriteContext, id: string): Promise<PatientFunding> {
    const row = await tx.getOptional<PatientFundingRow>(
      "SELECT * FROM patient_fundings WHERE id = ? AND owner_id = ?",
      [id, this.env.ownerId],
    );
    if (!row) throw new WriteError("That funding no longer exists.");
    return toPatientFunding(row);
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

  /** Brings the Bill to of each draft invoice billed through this funding up to date. */
  private async refreshDraftInvoices(
    tx: WriteContext,
    type: FundingType,
    funding: PatientFunding,
    now: string,
  ): Promise<void> {
    const rows = await tx.getAll<InvoiceRow>(
      "SELECT * FROM invoices WHERE patient_funding_id = ? AND status = 'draft' AND owner_id = ?",
      [funding.id, this.env.ownerId],
    );
    for (const invoice of rows.map(toInvoice)) {
      const billTo = refreshDraftBillTo(
        invoice.billTo ?? { kind: "patient", name: "", address: "" },
        type,
        funding,
      );
      if (billTo.kind !== "funding") continue;
      await tx.execute(
        `UPDATE invoices SET bill_to_name = ?, bill_to_address = ?, bill_to_funding_name = ?,
           bill_to_details = ?, updated_at = ? WHERE id = ?`,
        [
          billTo.name,
          billTo.address,
          billTo.fundingName,
          JSON.stringify(billTo.details),
          now,
          invoice.id,
        ],
      );
    }
  }

  // Settings (D11) ------------------------------------------------------------------

  /**
   * Saves the profile with trimmed values. Refused while a field shown on invoices
   * is empty; screens show `profileErrors` under each field before calling this.
   */
  async saveProfile(fields: ProfileFields): Promise<Profile> {
    const trimmed: ProfileFields = {
      fullName: { ...fields.fullName, value: fields.fullName.value.trim() },
      title: { ...fields.title, value: fields.title.value.trim() },
      clinicName: { ...fields.clinicName, value: fields.clinicName.value.trim() },
      address: { ...fields.address, value: fields.address.value.trim() },
      phone: { ...fields.phone, value: fields.phone.value.trim() },
    };
    const [firstError] = profileErrors(trimmed);
    if (firstError) throw new WriteError(firstError.message);
    const now = this.env.now();
    const profile = { ownerId: this.env.ownerId, ...trimmed, updatedAt: now };
    const { fullName, title, clinicName, address, phone } = trimmed;
    await this.db.writeTransaction((tx) =>
      this.upsertOwnRow(tx, "profiles", {
        full_name: fullName.value,
        full_name_on_invoice: fullName.showOnInvoice ? 1 : 0,
        title: title.value,
        title_on_invoice: title.showOnInvoice ? 1 : 0,
        clinic_name: clinicName.value,
        clinic_name_on_invoice: clinicName.showOnInvoice ? 1 : 0,
        address: address.value,
        address_on_invoice: address.showOnInvoice ? 1 : 0,
        phone: phone.value,
        phone_on_invoice: phone.showOnInvoice ? 1 : 0,
        updated_at: now,
      }),
    );
    return profile;
  }

  /** Adds a price list item. The name is required and the price is in whole cents. */
  async addPriceItem(input: { name: string; unitPriceCents: number }): Promise<PriceItem> {
    const now = this.env.now();
    const item = validPriceItem({
      id: this.env.newId(),
      ownerId: this.env.ownerId,
      name: input.name,
      unitPriceCents: input.unitPriceCents,
      createdAt: now,
      updatedAt: now,
    });
    await this.db.writeTransaction((tx) =>
      tx.execute(
        `INSERT INTO price_items (id, owner_id, name, unit_price_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [item.id, item.ownerId, item.name, item.unitPriceCents, now, now],
      ),
    );
    return item;
  }

  /** Changes a price list item. Invoice lines already copied from it don't change. */
  updatePriceItem(id: string, input: { name: string; unitPriceCents: number }): Promise<PriceItem> {
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<PriceItemRow>(
        "SELECT * FROM price_items WHERE id = ? AND owner_id = ?",
        [id, this.env.ownerId],
      );
      if (!row) throw new WriteError("That price list item no longer exists.");
      const item = validPriceItem({
        ...toPriceItem(row),
        name: input.name,
        unitPriceCents: input.unitPriceCents,
        updatedAt: this.env.now(),
      });
      await tx.execute(
        "UPDATE price_items SET name = ?, unit_price_cents = ?, updated_at = ? WHERE id = ?",
        [item.name, item.unitPriceCents, item.updatedAt, item.id],
      );
      return item;
    });
  }

  /**
   * Puts back a just-removed price list item with its own id, name and price (Undo).
   * If an item with that id is already there, that one is returned unchanged.
   */
  restorePriceItem(removed: PriceItem): Promise<PriceItem> {
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<PriceItemRow>(
        "SELECT * FROM price_items WHERE id = ? AND owner_id = ?",
        [removed.id, this.env.ownerId],
      );
      if (row) return toPriceItem(row);
      const item = validPriceItem({
        ...removed,
        ownerId: this.env.ownerId,
        updatedAt: this.env.now(),
      });
      await tx.execute(
        `INSERT INTO price_items (id, owner_id, name, unit_price_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [item.id, item.ownerId, item.name, item.unitPriceCents, item.createdAt, item.updatedAt],
      );
      return item;
    });
  }

  /**
   * Removes a price list item. Lines copied from it keep their name and price; the
   * server clears their link to it, and sync brings that back.
   */
  removePriceItem(id: string): Promise<void> {
    return this.db.writeTransaction(async (tx) => {
      const row = await tx.getOptional<{ id: string }>(
        "SELECT id FROM price_items WHERE id = ? AND owner_id = ?",
        [id, this.env.ownerId],
      );
      if (!row) throw new WriteError("That price list item no longer exists.");
      await tx.execute("DELETE FROM price_items WHERE id = ?", [id]);
    });
  }

  /**
   * Saves the default tax rate (basis points), how invoice numbers are built, including
   * the starting number (never below a number already used), and how invoices print
   * dates. Drafts show the new formats straight away; sent invoices keep the number
   * and date format they were sent with.
   */
  async saveSettings(input: {
    defaultTaxRateBasisPoints: number;
    invoiceNumberFormat: InvoiceNumberFormat;
    invoiceNumberStart: number;
    invoiceDateFormat: InvoiceDateFormat;
  }): Promise<PracticeSettings> {
    const parsed = practiceSettingsSchema.safeParse({
      ownerId: this.env.ownerId,
      ...input,
      updatedAt: this.env.now(),
    });
    if (!parsed.success) {
      const [field, part] = parsed.error.issues[0]?.path ?? [];
      throw new WriteError(
        field === "invoiceNumberFormat" && part === "prefix"
          ? "Keep the invoice number prefix to 20 characters or fewer."
          : field === "invoiceNumberFormat"
            ? "That invoice number format can't be saved. Check its parts and digits."
            : field === "invoiceNumberStart"
              ? (invoiceNumberStartProblem(input.invoiceNumberStart, 1) ??
                "Enter a whole number of at least 1.")
              : field === "invoiceDateFormat"
                ? "Choose one of the listed date formats."
                : "Enter a tax rate from 0 to 100%.",
      );
    }
    const settings = parsed.data;
    const format = settings.invoiceNumberFormat;
    await this.db.writeTransaction(async (tx) => {
      const highest = await tx.getOptional<{ number: number | null }>(
        "SELECT MAX(number) AS number FROM invoices WHERE owner_id = ?",
        [this.env.ownerId],
      );
      // Only a new starting number is checked: one saved earlier, now below the numbers
      // used since, does no harm (the next number is never below the highest + 1).
      const saved = await this.readSettings(tx);
      const problem =
        settings.invoiceNumberStart === saved.invoiceNumberStart
          ? null
          : invoiceNumberStartProblem(settings.invoiceNumberStart, (highest?.number ?? 0) + 1);
      if (problem) throw new WriteError(problem);
      await this.upsertOwnRow(tx, "practice_settings", {
        default_tax_rate_basis_points: settings.defaultTaxRateBasisPoints,
        invoice_number_prefix: format.prefix,
        invoice_number_order: format.order.join(","),
        invoice_number_show_prefix: format.shown.prefix ? 1 : 0,
        invoice_number_show_year: format.shown.year ? 1 : 0,
        invoice_number_show_month: format.shown.month ? 1 : 0,
        invoice_number_separator: format.separator,
        invoice_number_digits: format.digits,
        invoice_number_start: settings.invoiceNumberStart,
        invoice_date_format: settings.invoiceDateFormat,
        updated_at: settings.updatedAt,
      });
    });
    return settings;
  }

  /**
   * Saves the invoice style (desktop only). `logoPath` is the logo's Storage path,
   * or null for no logo. Invoices show the new style straight away, including sent
   * ones, since the style isn't stored per invoice.
   */
  async saveInvoiceStyle(input: {
    accentColor: AccentColor;
    font: InvoiceFont;
    headerLayout: HeaderLayout;
    footerNote: string;
    logoPath: string | null;
    footerLogoPath: string | null;
    showMadeWith: boolean;
  }): Promise<InvoiceStyle> {
    const parsed = invoiceStyleSchema.safeParse({
      ownerId: this.env.ownerId,
      ...input,
      updatedAt: this.env.now(),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      throw new WriteError(
        field === "footerNote"
          ? "Keep the footer note to 500 characters or fewer."
          : field === "logoPath" || field === "footerLogoPath"
            ? "That logo couldn't be used. Choose the image again."
            : "Choose one of the listed options.",
      );
    }
    const style = parsed.data;
    await this.db.writeTransaction((tx) =>
      this.upsertOwnRow(tx, "invoice_styles", {
        logo_path: style.logoPath,
        footer_logo_path: style.footerLogoPath,
        show_made_with: style.showMadeWith ? 1 : 0,
        accent_color: style.accentColor,
        font: style.font,
        header_layout: style.headerLayout,
        footer_note: style.footerNote,
        updated_at: style.updatedAt,
      }),
    );
    return style;
  }

  /**
   * Updates the practitioner's one row in a table (profile, settings, style), or
   * inserts it if there isn't one yet, with its fixed ID (ownRowId), so a first
   * save on two devices writes the same row and the server merges them (the later
   * save wins) instead of refusing one. Only the given columns are written.
   */
  private async upsertOwnRow(
    tx: WriteContext,
    table: OwnRowTable,
    values: Record<string, string | number | null>,
  ): Promise<void> {
    const existing = await tx.getOptional<{ id: string }>(
      `SELECT id FROM ${table} WHERE owner_id = ? LIMIT 1`,
      [this.env.ownerId],
    );
    if (existing) {
      // Only the given columns change, so one save never touches another's columns.
      await tx.execute(
        `UPDATE ${table} SET ${Object.keys(values)
          .map((column) => `${column} = ?`)
          .join(", ")} WHERE id = ?`,
        [...Object.values(values), existing.id],
      );
    } else {
      // A new row is uploaded as written, so the columns the server requires but this
      // save doesn't set go in at their defaults rather than empty.
      const row = { ...(table === "practice_settings" ? SETTINGS_DEFAULTS : {}), ...values };
      const columns = Object.keys(row);
      await tx.execute(
        `INSERT INTO ${table} (id, owner_id, ${columns.join(", ")}) VALUES (?, ?, ${columns.map(() => "?").join(", ")})`,
        [ownRowId(table, this.env.ownerId), this.env.ownerId, ...Object.values(row)],
      );
    }
  }
}

/** The server's defaults for the settings columns that can't be empty. */
const SETTINGS_DEFAULTS: Readonly<Record<string, string | number>> = {
  default_tax_rate_basis_points: 0,
  invoice_number_prefix: DEFAULT_INVOICE_NUMBER_FORMAT.prefix,
  invoice_number_order: DEFAULT_INVOICE_NUMBER_FORMAT.order.join(","),
  invoice_number_show_prefix: DEFAULT_INVOICE_NUMBER_FORMAT.shown.prefix ? 1 : 0,
  invoice_number_show_year: DEFAULT_INVOICE_NUMBER_FORMAT.shown.year ? 1 : 0,
  invoice_number_show_month: DEFAULT_INVOICE_NUMBER_FORMAT.shown.month ? 1 : 0,
  invoice_number_separator: DEFAULT_INVOICE_NUMBER_FORMAT.separator,
  invoice_number_digits: DEFAULT_INVOICE_NUMBER_FORMAT.digits,
  invoice_number_start: 1,
  invoice_date_format: DEFAULT_INVOICE_DATE_FORMAT,
  custom_fields: "[]",
  billing_payers: '["patient"]',
  invoice_frequency: "per_visit",
  draft_day: 1,
};

/**
 * The Bill to as the six invoice columns, in column order: kind, name, address, funding
 * name, funding id and details (JSON text). Self-pay must have an empty funding name,
 * no funding and "[]" or the server refuses the invoice.
 */
function billToColumns(
  billTo: InvoiceBillTo,
): [string, string, string, string, string | null, string] {
  if (billTo.kind === "patient") {
    return ["patient", billTo.name, billTo.address, "", null, "[]"];
  }
  return [
    "funding",
    billTo.name,
    billTo.address,
    billTo.fundingName,
    billTo.patientFundingId,
    JSON.stringify(billTo.details),
  ];
}

/** Maps rows, leaving out any that can't be read. */
function readable<R, T>(rows: R[], map: (row: R) => T): T[] {
  const mapped: T[] = [];
  for (const row of rows) {
    try {
      mapped.push(map(row));
    } catch (error) {
      if (!(error instanceof RowError)) throw error;
    }
  }
  return mapped;
}

/** The funding type if it fits the shared schema; otherwise the first problem, safe to show. */
function checkedFundingType(candidate: FundingType): FundingType {
  const result = fundingTypeSchema.safeParse(candidate);
  if (!result.success) {
    throw new FundingRuleError(result.error.issues[0]?.message ?? "Check this funding type.");
  }
  return result.data;
}

function validPriceItem(candidate: PriceItem): PriceItem {
  if (candidate.name.trim() === "") throw new WriteError("Give the item a name.");
  if (!Number.isSafeInteger(candidate.unitPriceCents) || candidate.unitPriceCents < 0) {
    throw new WriteError("Enter a price of $0.00 or more.");
  }
  return priceItemSchema.parse(candidate);
}

const PATIENT_ERROR_ORDER: readonly PatientDetailsErrorField[] = [
  "fullName",
  "parentNames",
  "email",
  "phone",
  "customDetails",
];

function firstPatientDetailsError(errors: PatientDetailsErrors): string | null {
  for (const field of PATIENT_ERROR_ORDER) {
    const message = errors[field];
    if (message) return message;
  }
  return null;
}

function serializePatientCustomDetails(details: readonly PatientCustomDetailInput[]): string {
  return JSON.stringify(
    details.map((detail) => ({
      id: detail.id,
      label: detail.label,
      value: detail.value,
      show_on_invoice: detail.showOnInvoice,
    })),
  );
}

/** Profile details if they fit the shared schema; otherwise the first problem, safe to show. */
function checkedProfileDetails(details: ProfileDetails | undefined): ProfileDetails {
  const result = profileDetailsSchema.safeParse(details ?? {});
  if (!result.success) {
    throw new WriteError(result.error.issues[0]?.message ?? "Check the details for this person.");
  }
  return result.data;
}

/** A line with its own name and price, copied like a price list item but with no link to one. */
function freeLineCopy(input: { name: string; unitPriceCents: number; quantity?: number }) {
  const name = input.name.trim();
  if (name === "") throw new WriteError("Give the line a name.");
  if (!Number.isSafeInteger(input.unitPriceCents) || input.unitPriceCents < 0) {
    throw new WriteError("Enter a price of $0.00 or more.");
  }
  if (!Number.isSafeInteger(input.quantity ?? 1) || (input.quantity ?? 1) < 1) {
    throw new WriteError("Quantity must be a whole number of at least 1.");
  }
  const copy = lineFromPriceItem(
    { id: "free", name, unitPriceCents: input.unitPriceCents },
    input.quantity ?? 1,
  );
  return { ...copy, priceItemId: null };
}

/** The template if it fits the shared schema; otherwise the first problem, safe to show. */
function checkedNoteTemplate(candidate: NoteTemplate): NoteTemplate {
  const result = noteTemplateSchema.safeParse(candidate);
  if (!result.success) {
    throw new WriteError(result.error.issues[0]?.message ?? "Check this template.");
  }
  return result.data;
}
