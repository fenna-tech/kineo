import { z } from "zod";
import { DEFAULT_INVOICE_DATE_FORMAT, INVOICE_DATE_FORMATS } from "../dates/display";
import { invoiceNumberFormatSchema, MAX_INVOICE_NUMBER_START } from "../invoices/number";
import { MAX_TAX_RATE_BASIS_POINTS } from "../money";
import {
  MAX_PARENT_NAME_LENGTH,
  MAX_PARENT_NAMES,
  MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH,
  MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH,
  MAX_PATIENT_CUSTOM_DETAILS,
  MAX_PATIENT_EMAIL_LENGTH,
  MAX_PATIENT_PHONE_LENGTH,
  isPatientEmail,
} from "../patients/details";
import { profileDetailsSchema } from "../practice/details";
import {
  billingPayerSchema,
  invoiceFrequencySchema,
  patientFieldGroupSchema,
  personTermSchema,
  customPersonTermSchema,
  practiceCustomFieldsSchema,
} from "../practice/profiles";
import { visitSectionsSchema } from "../practice/templates";

/**
 * Zod schemas for every record Kineō stores. Shapes use camelCase; the data
 * layer maps them to snake_case columns. Every practitioner-owned record has
 * `ownerId`, the Clerk user ID that row-level security is keyed on.
 */

const id = z.uuid();
const ownerId = z.string().trim().min(1);
const timestamp = z.iso.datetime({ offset: true });
const requiredText = z.string().trim().min(1);

/** A whole number of cents that is zero or more. */
export const centsSchema = z.int().nonnegative();

/** A tax rate in basis points (5% = 500), from 0 to 100%. */
export const taxRateSchema = z.int().min(0).max(MAX_TAX_RATE_BASIS_POINTS);

export const invoiceStatusSchema = z.enum(["draft", "sent", "paid", "cancelled"]);

export const patientCustomDetailSchema = z.object({
  id,
  label: z.string().trim().min(1).max(MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH),
  value: z.string().trim().min(1).max(MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH),
  showOnInvoice: z.boolean(),
});

/** A shown patient detail copied onto an invoice. */
export const invoicePatientDetailSchema = z.object({
  id: z.string().trim().min(1),
  label: z.string().trim().min(1).max(MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH),
  value: z.string().trim().max(MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH),
});

export const patientSchema = z
  .object({
    id,
    ownerId,
    fullName: requiredText,
    reasonForVisit: z.string().trim().nullable(),
    /** Where self-pay invoices are addressed; undefined is the same as "". */
    billingAddress: z.string().trim().max(500).optional(),
    isChild: z.boolean().default(false),
    parentNames: z
      .array(z.string().trim().max(MAX_PARENT_NAME_LENGTH))
      .max(MAX_PARENT_NAMES)
      .default([]),
    parentNamesOnInvoice: z.boolean().default(false),
    email: z.string().trim().max(MAX_PATIENT_EMAIL_LENGTH).default(""),
    emailOnInvoice: z.boolean().default(false),
    phone: z.string().trim().max(MAX_PATIENT_PHONE_LENGTH).default(""),
    phoneOnInvoice: z.boolean().default(false),
    customDetails: z.array(patientCustomDetailSchema).max(MAX_PATIENT_CUSTOM_DETAILS).default([]),
    detailsRequired: z.boolean().default(false),
    /** Practice-specific details such as room, stay dates and contacts. */
    profileDetails: profileDetailsSchema.default({}),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((patient, ctx) => {
    if (!patient.isChild && patient.parentNames.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["parentNames"],
        message: "Only child patients can have parent names.",
      });
    }
    if (patient.email !== "" && !isPatientEmail(patient.email)) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Enter an email like name@example.com.",
      });
    }
    const labels = new Set<string>();
    const ids = new Set<string>();
    patient.customDetails.forEach((detail, index) => {
      const label = detail.label.trim().toLowerCase();
      if (labels.has(label)) {
        ctx.addIssue({
          code: "custom",
          path: ["customDetails", index, "label"],
          message: "Each detail needs its own label.",
        });
      }
      labels.add(label);
      const detailId = detail.id.toLowerCase();
      if (ids.has(detailId)) {
        ctx.addIssue({
          code: "custom",
          path: ["customDetails", index, "id"],
          message: "Each detail needs its own id.",
        });
      }
      ids.add(detailId);
    });
    if (patient.detailsRequired) {
      if (patient.email === "") {
        ctx.addIssue({
          code: "custom",
          path: ["email"],
          message: "Add an email so you can reach this patient.",
        });
      }
      if (patient.phone === "") {
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message: "Add a phone number so you can reach this patient.",
        });
      }
      if (patient.isChild && !patient.parentNames.some((name) => name !== "")) {
        ctx.addIssue({
          code: "custom",
          path: ["parentNames"],
          message: "Add a parent's name.",
        });
      }
    }
  });

export const visitSchema = z.object({
  id,
  ownerId,
  patientId: id,
  /** Calendar date of the visit, YYYY-MM-DD. */
  visitDate: z.iso.date(),
  note: z.string(),
  noteEditedAt: timestamp,
  /** The one invoice this visit is on, if any. */
  invoiceId: id.nullable(),
  /** The note template this visit was written in; null for a plain note. */
  templateId: id.nullable().default(null),
  /** What was written per template section; null for a plain note. */
  sections: visitSectionsSchema.default(null),
  createdAt: timestamp,
  updatedAt: timestamp,
});

export const priceItemSchema = z.object({
  id,
  ownerId,
  name: requiredText,
  unitPriceCents: centsSchema,
  createdAt: timestamp,
  updatedAt: timestamp,
});

/**
 * An item on a visit, copied from the price list when it is added to the note.
 * Name and price never change with the price list.
 */
export const visitItemSchema = z.object({
  id,
  ownerId,
  visitId: id,
  /** The price list item this was copied from; null if that item was deleted. */
  priceItemId: id.nullable(),
  name: requiredText,
  unitPriceCents: centsSchema,
  quantity: z.int().min(1),
  /** Display order on the visit, starting at 0. */
  position: z.int().nonnegative(),
  createdAt: timestamp,
});

/**
 * A line on an invoice. Name and price are copied from the price list when the
 * line is added, so later price list changes never alter an existing invoice.
 */
export const lineItemSchema = z.object({
  id,
  ownerId,
  invoiceId: id,
  /** The price list item this line was copied from; null if that item was deleted. */
  priceItemId: id.nullable(),
  name: requiredText,
  unitPriceCents: centsSchema,
  quantity: z.int().min(1),
  /** Display order on the invoice, starting at 0. */
  position: z.int().nonnegative(),
  /** The visit date (YYYY-MM-DD) this line is for; funded invoices need one, self-pay keeps null. */
  serviceDate: z.iso.date().nullable().optional(),
  /** The visit this line was copied from, if it came from a note's items. */
  visitId: id.nullable().optional(),
  /**
   * The month (YYYY-MM) a monthly-run line bills, so running the month again never adds it
   * twice; null or missing for every other line.
   */
  billingMonth: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .nullable()
    .optional(),
});

export const fundingDetailKindSchema = z.enum(["text", "date"]);

export const fundingDetailSchema = z.object({
  id,
  label: z.string().trim().min(1).max(80),
  kind: fundingDetailKindSchema,
  showOnInvoice: z.boolean(),
});

/** A kind of funder (e.g. a ministry or insurer) with the recipient and details its invoices need. */
export const fundingTypeSchema = z
  .object({
    id,
    ownerId,
    name: z.string().trim().min(1).max(80),
    /** May be empty; sending is blocked until it is filled in. */
    recipientName: z.string().trim().max(200),
    recipientAddress: z.string().trim().max(500),
    details: z.array(fundingDetailSchema).max(20),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((type, ctx) => {
    const labels = new Set<string>();
    const ids = new Set<string>();
    type.details.forEach((detail, index) => {
      const label = detail.label.trim().toLowerCase();
      if (labels.has(label)) {
        ctx.addIssue({
          code: "custom",
          path: ["details", index, "label"],
          message: "Two details can't have the same name.",
        });
      }
      labels.add(label);
      if (ids.has(detail.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["details", index, "id"],
          message: "Each detail needs its own id.",
        });
      }
      ids.add(detail.id);
    });
  });

/** One patient's funding: their own values and period. Name, recipient and detail labels come from the type. */
export const patientFundingSchema = z
  .object({
    id,
    ownerId,
    patientId: id,
    /** Null once the type is deleted; such a funding is hidden. */
    fundingTypeId: id.nullable(),
    /** Keyed by the type's detail id. */
    detailValues: z.record(z.uuid(), z.string().trim().max(200)),
    periodStart: z.iso.date().nullable(),
    periodEnd: z.iso.date().nullable(),
    endedOn: z.iso.date().nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((funding, ctx) => {
    if (funding.periodStart && funding.periodEnd && funding.periodEnd < funding.periodStart) {
      ctx.addIssue({
        code: "custom",
        path: ["periodEnd"],
        message: "The period can't end before it starts.",
      });
    }
  });

/** A shown detail copied onto an invoice. */
export const billToDetailSchema = z.object({
  id,
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().max(200),
});

/** Who an invoice is addressed to, copied onto the invoice when it is created. */
export const invoiceBillToSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("patient"),
    name: z.string().trim().max(200),
    address: z.string().trim().max(500),
  }),
  z.object({
    kind: z.literal("funding"),
    patientFundingId: id.nullable(),
    fundingName: z.string().trim().min(1).max(80),
    name: z.string().trim().max(200),
    address: z.string().trim().max(500),
    details: z.array(billToDetailSchema).max(20),
  }),
]);

export const invoiceSchema = z
  .object({
    id,
    ownerId,
    patientId: id,
    /** Whole number unique per practitioner; shown in the practice's number format. */
    number: z.int().min(1),
    /**
     * The number as printed when the invoice was sent ("INV-2026-0042"), kept so it
     * never changes afterwards; null while it's a draft.
     */
    displayNumber: z.string().trim().min(1).max(60).nullable().optional(),
    /**
     * How the invoice's dates were printed when it was sent, kept so they never change
     * afterwards; null while it's a draft (and on invoices sent before the setting).
     */
    dateFormat: z.enum(INVOICE_DATE_FORMATS).nullable().optional(),
    status: invoiceStatusSchema,
    taxEnabled: z.boolean(),
    taxRateBasisPoints: taxRateSchema,
    sentAt: timestamp.nullable(),
    paidAt: timestamp.nullable(),
    /** When a sent invoice was cancelled; only a cancelled invoice has one. */
    cancelledAt: timestamp.nullable(),
    /** The dates (YYYY-MM-DD) of the visits a cancelled invoice let go of; null otherwise. */
    cancelledVisitDates: z.array(z.iso.date()).nullable(),
    /** Who the invoice is for; undefined means self-pay, addressed to the patient. */
    billTo: invoiceBillToSchema.optional(),
    /** Shown patient details copied onto the invoice when it is created. */
    patientDetails: z.array(invoicePatientDetailSchema).max(23).optional(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((invoice, ctx) => {
    const needsSentAt = invoice.status !== "draft";
    const needsPaidAt = invoice.status === "paid";
    if (needsSentAt !== (invoice.sentAt !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["sentAt"],
        message: needsSentAt
          ? "A sent, paid or cancelled invoice needs a sent date."
          : "A draft invoice can't have a sent date.",
      });
    }
    if (needsPaidAt !== (invoice.paidAt !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["paidAt"],
        message: needsPaidAt
          ? "A paid invoice needs a paid date."
          : "Only a paid invoice can have a paid date.",
      });
    }
    const cancelled = invoice.status === "cancelled";
    if (cancelled !== (invoice.cancelledAt !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["cancelledAt"],
        message: cancelled
          ? "A cancelled invoice needs a cancelled date."
          : "Only a cancelled invoice can have a cancelled date.",
      });
    }
    if (cancelled !== (invoice.cancelledVisitDates !== null)) {
      ctx.addIssue({
        code: "custom",
        path: ["cancelledVisitDates"],
        message: cancelled
          ? "A cancelled invoice keeps the dates of its visits."
          : "Only a cancelled invoice keeps visit dates.",
      });
    }
  });

/** One profile field and whether it appears on invoices. */
export const profileFieldSchema = z.object({
  value: z.string().trim(),
  showOnInvoice: z.boolean(),
});

export const profileSchema = z.object({
  ownerId,
  fullName: profileFieldSchema,
  title: profileFieldSchema,
  clinicName: profileFieldSchema,
  address: profileFieldSchema,
  phone: profileFieldSchema,
  updatedAt: timestamp,
});

/** Settings from "Price list and tax" that aren't price list items. */
export const practiceSettingsSchema = z.object({
  ownerId,
  defaultTaxRateBasisPoints: taxRateSchema,
  /** How invoice numbers are built: parts, separator, digits and prefix text. */
  invoiceNumberFormat: invoiceNumberFormatSchema,
  /** The lowest number for the next invoice, to carry on from numbers used before. */
  invoiceNumberStart: z.int().min(1).max(MAX_INVOICE_NUMBER_START),
  /** How invoices print dates ("December 6, 2026"). */
  invoiceDateFormat: z.enum(INVOICE_DATE_FORMATS).default(DEFAULT_INVOICE_DATE_FORMAT),
  /** What the practice calls the people it sees; null means patients. */
  personTerm: personTermSchema.nullable().default(null),
  /** The practice's own word for one and several; when set it replaces personTerm. */
  customPersonTerm: customPersonTermSchema.nullable().default(null),
  /** Patient field groups to show; null means DEFAULT_FIELD_GROUPS. */
  patientFieldGroups: z
    .array(patientFieldGroupSchema)
    .refine((groups) => new Set(groups).size === groups.length, {
      message: "Each field group can only be listed once.",
    })
    .nullable()
    .default(null),
  /** Fields the practice added itself, shown on every patient. */
  customFields: practiceCustomFieldsSchema.default([]),
  billingPayers: z
    .array(billingPayerSchema)
    .min(1)
    .max(4)
    .refine((payers) => new Set(payers).size === payers.length, {
      message: "Each payer can only be listed once.",
    })
    .default(["patient"]),
  invoiceFrequency: invoiceFrequencySchema.default("per_visit"),
  /** The day of the month (1 to 28) monthly invoice drafts start. */
  draftDay: z.int().min(1).max(28).default(1),
  onboardedAt: timestamp.nullable().default(null),
  updatedAt: timestamp,
});

export const accentColorSchema = z.enum(["sky", "forest", "ocean", "plum", "charcoal"]);
export const invoiceFontSchema = z.enum(["nunito", "serif", "clean"]);
export const headerLayoutSchema = z.enum(["logo-left", "centred"]);

/** Invoice style. Desktop only; the phone app never edits this. */
export const invoiceStyleSchema = z.object({
  ownerId,
  /** Storage path of the uploaded logo, or null for no logo. */
  logoPath: z.string().trim().min(1).nullable(),
  /** Storage path of the uploaded footer logo, or null for none. */
  footerLogoPath: z.string().trim().min(1).nullable(),
  /** Whether the invoice footer shows the "Made with Kineō" line. */
  showMadeWith: z.boolean(),
  accentColor: accentColorSchema,
  font: invoiceFontSchema,
  headerLayout: headerLayoutSchema,
  footerNote: z.string().trim().max(500),
  updatedAt: timestamp,
});
