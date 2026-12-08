import {
  DEFAULT_INVOICE_DATE_FORMAT,
  DEFAULT_INVOICE_NUMBER_FORMAT,
  customPersonTermSchema,
  fundingTypeSchema,
  invoiceSchema,
  invoiceStyleSchema,
  lineItemSchema,
  noteTemplateSchema,
  patientFundingSchema,
  patientSchema,
  practiceSettingsSchema,
  priceItemSchema,
  profileSchema,
  visitItemSchema,
  visitSchema,
  type CustomPersonTerm,
  type FundingType,
  type Invoice,
  type InvoiceStyle,
  type LineItem,
  type NoteTemplate,
  type Patient,
  type PatientFunding,
  type PracticeSettings,
  type PriceItem,
  type Profile,
  type Visit,
  type VisitItem,
} from "@kineo/shared";
import type {
  FundingTypeRow,
  InvoiceLineRow,
  InvoiceRow,
  InvoiceStyleRow,
  NoteTemplateRow,
  PatientFundingRow,
  PatientRow,
  PracticeSettingsRow,
  PriceItemRow,
  ProfileRow,
  VisitItemRow,
  VisitRow,
} from "./schema";

/**
 * Local rows (snake_case, booleans as 0/1, Postgres text timestamps) to the shared
 * models the screens use. Every result is checked against the shared Zod schema;
 * a row that doesn't fit throws a RowError, never a half-filled record.
 */

/** A row that couldn't be read. Names the table only, never the row's contents. */
export class RowError extends Error {
  override name = "RowError";
  constructor(readonly table: string) {
    super(`A row in ${table} couldn't be read.`);
  }
}

/**
 * Postgres writes timestamps as `2026-11-12 03:15:00.123+00`; the models use ISO
 * 8601 (`2026-11-12T03:15:00.123+00:00`). Already-ISO values pass through.
 */
export function toIsoTimestamp(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  return value
    .trim()
    .replace(" ", "T")
    .replace(/([+-]\d{2})$/, "$1:00");
}

const flag = (value: number | null | undefined) =>
  value !== null && value !== undefined && value !== 0;

const field = (value: string | null | undefined, shown: number | null | undefined) => ({
  value: value ?? "",
  showOnInvoice: flag(shown),
});

function parse<T>(
  table: string,
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } },
  value: unknown,
): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new RowError(table);
  return result.data;
}

export function toPatient(row: PatientRow): Patient {
  const parentNames = parseJson("patients", row.parent_names, []);
  if (!Array.isArray(parentNames)) throw new RowError("patients");
  const customDetails = parseJson("patients", row.custom_details, []);
  if (!Array.isArray(customDetails)) throw new RowError("patients");
  return parse("patients", patientSchema, {
    id: row.id,
    ownerId: row.owner_id,
    fullName: row.full_name,
    reasonForVisit: row.reason_for_visit ?? null,
    billingAddress: row.billing_address ?? "",
    isChild: flag(row.is_child),
    parentNames,
    parentNamesOnInvoice: flag(row.parent_names_on_invoice),
    email: row.email ?? "",
    emailOnInvoice: flag(row.email_on_invoice),
    phone: row.phone ?? "",
    phoneOnInvoice: flag(row.phone_on_invoice),
    // The server stores snake_case keys inside the JSON.
    customDetails: customDetails.map((item: unknown) =>
      isRecord(item)
        ? {
            id: item.id,
            label: item.label,
            value: item.value,
            showOnInvoice: item.show_on_invoice,
          }
        : item,
    ),
    detailsRequired: flag(row.details_required),
    profileDetails: profileDetailsFromJson(row.profile_details),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

export function toVisit(row: VisitRow): Visit {
  return parse("visits", visitSchema, {
    id: row.id,
    ownerId: row.owner_id,
    patientId: row.patient_id,
    visitDate: row.visit_date,
    note: row.note ?? "",
    noteEditedAt: toIsoTimestamp(row.note_edited_at),
    invoiceId: row.invoice_id ?? null,
    templateId: row.template_id ?? null,
    sections: parseJson("visits", row.sections, null),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

/** A note template; its sections arrive as JSON text. */
export function toNoteTemplate(row: NoteTemplateRow): NoteTemplate {
  const sections = parseJson("note_templates", row.sections, []);
  if (!Array.isArray(sections)) throw new RowError("note_templates");
  return parse("note_templates", noteTemplateSchema, {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    description: row.description ?? "",
    sections,
    isDefault: flag(row.is_default),
    position: row.position ?? 0,
    archivedAt: toIsoTimestamp(row.archived_at),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

export function toPriceItem(row: PriceItemRow): PriceItem {
  return parse("price_items", priceItemSchema, {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    unitPriceCents: row.unit_price_cents,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

export function toVisitItem(row: VisitItemRow): VisitItem {
  return parse("visit_items", visitItemSchema, {
    id: row.id,
    ownerId: row.owner_id,
    visitId: row.visit_id,
    priceItemId: row.price_item_id ?? null,
    name: row.name,
    unitPriceCents: row.unit_price_cents,
    quantity: row.quantity,
    position: row.position ?? 0,
    createdAt: toIsoTimestamp(row.created_at),
  });
}

export function toLineItem(row: InvoiceLineRow): LineItem {
  return parse("invoice_lines", lineItemSchema, {
    id: row.id,
    ownerId: row.owner_id,
    invoiceId: row.invoice_id,
    priceItemId: row.price_item_id ?? null,
    visitId: row.visit_id ?? null,
    name: row.name,
    unitPriceCents: row.unit_price_cents,
    quantity: row.quantity,
    position: row.position ?? 0,
    serviceDate: row.service_date ?? null,
    billingMonth: row.billing_month ?? null,
  });
}

/** A synced JSON array of dates (a jsonb column arrives as its JSON text), or null. */
function toDateList(value: string | null | undefined): unknown[] | null {
  if (value === null || value === undefined || value === "") return null;
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** A synced jsonb column arrives as JSON text; anything that isn't valid JSON can't be read. */
function parseJson(table: string, text: string | null | undefined, fallback: unknown): unknown {
  if (text === null || text === undefined || text === "") return fallback;
  try {
    return JSON.parse(text);
  } catch {
    throw new RowError(table);
  }
}

const PROFILE_DETAIL_KEYS: readonly (readonly [camel: string, snake: string])[] = [
  ["admittedOn", "admitted_on"],
  ["dischargedOn", "discharged_on"],
  ["careLevel", "care_level"],
  ["dateOfBirth", "date_of_birth"],
  ["fundingSource", "funding_source"],
  ["monthlyRateCents", "monthly_rate_cents"],
  ["monthlyRateLabel", "monthly_rate_label"],
];

/** Renames keys one way: `from` picks the source name of each pair. */
function renameKeys(
  value: Record<string, unknown>,
  pairs: readonly (readonly [string, string])[],
  toCamel: boolean,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...value };
  for (const [camel, snake] of pairs) {
    const [from, to] = toCamel ? [snake, camel] : [camel, snake];
    if (from in out) {
      out[to] = out[from];
      delete out[from];
    }
  }
  return out;
}

/** Patient profile details from their JSON text (snake_case keys inside); null or empty is {}. */
export function profileDetailsFromJson(text: string | null | undefined): unknown {
  const value = parseJson("patients", text, {});
  if (!isRecord(value)) throw new RowError("patients");
  const renamed = renameKeys(value, PROFILE_DETAIL_KEYS, true);
  if (Array.isArray(renamed.contacts)) {
    renamed.contacts = renamed.contacts.map((contact: unknown) =>
      isRecord(contact) ? renameKeys(contact, [["billTo", "bill_to"]], true) : contact,
    );
  }
  return renamed;
}

/** Profile details as the JSON text the server stores (snake_case keys inside). */
export function profileDetailsToJson(details: Record<string, unknown>): string {
  const renamed = renameKeys(details, PROFILE_DETAIL_KEYS, false);
  if (Array.isArray(renamed.contacts)) {
    renamed.contacts = renamed.contacts.map((contact: unknown) =>
      isRecord(contact) ? renameKeys(contact, [["billTo", "bill_to"]], false) : contact,
    );
  }
  return JSON.stringify(renamed);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function toBillTo(row: InvoiceRow): unknown {
  if (row.bill_to_kind !== "funding") {
    return { kind: "patient", name: row.bill_to_name ?? "", address: row.bill_to_address ?? "" };
  }
  const details = parseJson("invoices", row.bill_to_details, []);
  if (!Array.isArray(details)) throw new RowError("invoices");
  return {
    kind: "funding",
    patientFundingId: row.patient_funding_id ?? null,
    fundingName: row.bill_to_funding_name ?? "",
    name: row.bill_to_name ?? "",
    address: row.bill_to_address ?? "",
    details,
  };
}

export function toInvoice(row: InvoiceRow): Invoice {
  const patientDetails = parseJson("invoices", row.patient_details, []);
  if (!Array.isArray(patientDetails)) throw new RowError("invoices");
  return parse("invoices", invoiceSchema, {
    id: row.id,
    ownerId: row.owner_id,
    patientId: row.patient_id,
    number: row.number,
    displayNumber: row.display_number ?? null,
    dateFormat: row.date_format ?? null,
    status: row.status,
    taxEnabled: flag(row.tax_enabled),
    taxRateBasisPoints: row.tax_rate_basis_points ?? 0,
    sentAt: toIsoTimestamp(row.sent_at),
    paidAt: toIsoTimestamp(row.paid_at),
    cancelledAt: toIsoTimestamp(row.cancelled_at),
    cancelledVisitDates: toDateList(row.cancelled_visit_dates),
    billTo: toBillTo(row),
    patientDetails,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

export function toFundingType(row: FundingTypeRow): FundingType {
  const details = parseJson("funding_types", row.details, []);
  if (!Array.isArray(details)) throw new RowError("funding_types");
  return parse("funding_types", fundingTypeSchema, {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    recipientName: row.recipient_name ?? "",
    recipientAddress: row.recipient_address ?? "",
    // The server stores snake_case keys inside the JSON.
    details: details.map((item: unknown) =>
      isRecord(item)
        ? {
            id: item.id,
            label: item.label,
            kind: item.kind,
            showOnInvoice: item.show_on_invoice,
          }
        : item,
    ),
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

export function toPatientFunding(row: PatientFundingRow): PatientFunding {
  const values = parseJson("patient_fundings", row.detail_values, {});
  if (!isRecord(values)) throw new RowError("patient_fundings");
  return parse("patient_fundings", patientFundingSchema, {
    id: row.id,
    ownerId: row.owner_id,
    patientId: row.patient_id,
    fundingTypeId: row.funding_type_id ?? null,
    detailValues: values,
    periodStart: row.period_start ?? null,
    periodEnd: row.period_end ?? null,
    endedOn: row.ended_on ?? null,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  });
}

/**
 * The profile, or the server's defaults (every field empty and hidden) if the
 * practitioner hasn't saved one yet. `now` stands in for the missing updated time.
 */
export function toProfile(row: ProfileRow | undefined, ownerId: string, now: string): Profile {
  return parse("profiles", profileSchema, {
    ownerId: row?.owner_id ?? ownerId,
    fullName: field(row?.full_name, row?.full_name_on_invoice),
    title: field(row?.title, row?.title_on_invoice),
    clinicName: field(row?.clinic_name, row?.clinic_name_on_invoice),
    address: field(row?.address, row?.address_on_invoice),
    phone: field(row?.phone, row?.phone_on_invoice),
    updatedAt: toIsoTimestamp(row?.updated_at) ?? now,
  });
}

/**
 * Settings, or the server's defaults (no tax; invoice numbers are the number alone,
 * four digits, from 1).
 */
export function toSettings(
  row: PracticeSettingsRow | undefined,
  ownerId: string,
  now: string,
): PracticeSettings {
  const defaults = DEFAULT_INVOICE_NUMBER_FORMAT;
  const { prefix, separator } = prefixAndSeparator(row);
  const customFields = parseJson("practice_settings", row?.custom_fields, []);
  if (!Array.isArray(customFields)) throw new RowError("practice_settings");
  return parse("practice_settings", practiceSettingsSchema, {
    ownerId: row?.owner_id ?? ownerId,
    defaultTaxRateBasisPoints: row?.default_tax_rate_basis_points ?? 0,
    invoiceNumberFormat: {
      prefix,
      order: row?.invoice_number_order?.split(",") ?? defaults.order,
      shown: {
        prefix: flagOr(row?.invoice_number_show_prefix, defaults.shown.prefix),
        year: flagOr(row?.invoice_number_show_year, defaults.shown.year),
        month: flagOr(row?.invoice_number_show_month, defaults.shown.month),
      },
      separator,
      digits: row?.invoice_number_digits ?? defaults.digits,
    },
    invoiceNumberStart: row?.invoice_number_start ?? 1,
    invoiceDateFormat: row?.invoice_date_format ?? DEFAULT_INVOICE_DATE_FORMAT,
    personTerm: row?.person_term ?? null,
    customPersonTerm: customPersonTermOf(row),
    patientFieldGroups: parseJson("practice_settings", row?.patient_field_groups, null),
    // The server stores snake_case keys inside the JSON.
    customFields: customFields.map((item: unknown) =>
      isRecord(item)
        ? { id: item.id, label: item.label, showOnInvoice: item.show_on_invoice }
        : item,
    ),
    billingPayers: parseJson("practice_settings", row?.billing_payers, ["patient"]),
    invoiceFrequency: row?.invoice_frequency ?? "per_visit",
    draftDay: row?.draft_day ?? 1,
    onboardedAt: toIsoTimestamp(row?.onboarded_at),
    updatedAt: toIsoTimestamp(row?.updated_at) ?? now,
  });
}

/**
 * The practice's own words for people. The server checks them more loosely than the
 * apps, so words the apps wouldn't accept fall back to the built-in word rather than
 * stopping the settings from loading.
 */
function customPersonTermOf(row: PracticeSettingsRow | undefined): CustomPersonTerm | null {
  const parsed = customPersonTermSchema.safeParse({
    singular: row?.person_term_singular,
    plural: row?.person_term_plural,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * The prefix and separator. A row from before invoice numbers had parts (no separator
 * yet, until the server's change arrives) is read as the server rewrites it:
 * "INV-" is prefix "INV" with "-" between the parts, and a prefix ending in no
 * separator has none, so numbers look the same as before.
 */
function prefixAndSeparator(row: PracticeSettingsRow | undefined): {
  prefix: string;
  separator: string;
} {
  const prefix = (row?.invoice_number_prefix ?? "").trim();
  if (row?.invoice_number_separator !== null && row?.invoice_number_separator !== undefined) {
    return { prefix, separator: row.invoice_number_separator };
  }
  const last = prefix.slice(-1);
  if (last === "-" || last === "/" || last === ".") {
    return { prefix: prefix.slice(0, -1).trim(), separator: last };
  }
  return { prefix, separator: prefix === "" ? DEFAULT_INVOICE_NUMBER_FORMAT.separator : "" };
}

/** A 0/1 column, or `fallback` while it's empty (a row from before the column). */
function flagOr(value: number | null | undefined, fallback: boolean): boolean {
  return value === null || value === undefined ? fallback : flag(value);
}

/** Invoice style, or the server's defaults (sky, clean, logo left, no logo). */
export function toInvoiceStyle(
  row: InvoiceStyleRow | undefined,
  ownerId: string,
  now: string,
): InvoiceStyle {
  return parse("invoice_styles", invoiceStyleSchema, {
    ownerId: row?.owner_id ?? ownerId,
    logoPath: row?.logo_path ?? null,
    footerLogoPath: row?.footer_logo_path ?? null,
    accentColor: row?.accent_color ?? "sky",
    font: row?.font ?? "clean",
    headerLayout: row?.header_layout ?? "logo-left",
    footerNote: row?.footer_note ?? "",
    showMadeWith: flagOr(row?.show_made_with, true),
    updatedAt: toIsoTimestamp(row?.updated_at) ?? now,
  });
}
