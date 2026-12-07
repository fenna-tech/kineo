import type { InvoicePatientDetail, Patient } from "../types/models";

/** Limits and validation rules for patient contact and custom details, matching the server. */

export const MAX_PARENT_NAMES = 4;
export const MAX_PARENT_NAME_LENGTH = 200;
export const MAX_PATIENT_EMAIL_LENGTH = 254;
export const MAX_PATIENT_PHONE_LENGTH = 40;
export const MAX_PATIENT_CUSTOM_DETAILS = 20;
export const MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH = 80;
export const MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH = 500;
export const PATIENT_EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Whether a trimmed email is short enough and looks like an email. The length is
 * checked first so the pattern never runs on a very long string, where it can
 * backtrack for a long time.
 */
export function isPatientEmail(email: string): boolean {
  return email.length <= MAX_PATIENT_EMAIL_LENGTH && PATIENT_EMAIL_PATTERN.test(email);
}

export type PatientDetailsErrorField =
  "fullName" | "parentNames" | "email" | "phone" | "customDetails";

export type PatientDetailsErrors = Partial<Record<PatientDetailsErrorField, string>>;

export interface PatientCustomDetailInput {
  id: string;
  label: string;
  value: string;
  showOnInvoice: boolean;
}

export interface PatientDetailsInput {
  fullName: string;
  isChild?: boolean;
  parentNames?: readonly string[];
  parentNamesOnInvoice?: boolean;
  email?: string;
  emailOnInvoice?: boolean;
  phone?: string;
  phoneOnInvoice?: boolean;
  customDetails?: readonly PatientCustomDetailInput[];
}

export interface NormalisedPatientDetails {
  fullName: string;
  isChild: boolean;
  parentNames: string[];
  parentNamesOnInvoice: boolean;
  email: string;
  emailOnInvoice: boolean;
  phone: string;
  phoneOnInvoice: boolean;
  customDetails: PatientCustomDetailInput[];
}

export type InvoicePatientDetailsSource = Pick<
  Patient,
  | "isChild"
  | "parentNames"
  | "parentNamesOnInvoice"
  | "email"
  | "emailOnInvoice"
  | "phone"
  | "phoneOnInvoice"
  | "customDetails"
>;

/** Trims inputs, drops blank parent entries, and clears parent fields when not a child. */
export function normalisePatientDetails(input: PatientDetailsInput): NormalisedPatientDetails {
  const isChild = Boolean(input.isChild);
  const parentNames = isChild
    ? (input.parentNames ?? []).map((name) => name.trim()).filter((name) => name !== "")
    : [];

  return {
    fullName: input.fullName.trim(),
    isChild,
    parentNames,
    parentNamesOnInvoice: isChild && Boolean(input.parentNamesOnInvoice),
    email: (input.email ?? "").trim(),
    emailOnInvoice: Boolean(input.emailOnInvoice),
    phone: (input.phone ?? "").trim(),
    phoneOnInvoice: Boolean(input.phoneOnInvoice),
    customDetails: (input.customDetails ?? []).map((detail) => ({
      id: detail.id.trim(),
      label: detail.label.trim(),
      value: detail.value.trim(),
      showOnInvoice: detail.showOnInvoice,
    })),
  };
}

/** Problems with a patient's details form; `required` enforces contact and parent fields. */
export function patientDetailsErrors(
  input: PatientDetailsInput,
  options: { required: boolean },
): PatientDetailsErrors {
  const errors: PatientDetailsErrors = {};

  if (input.fullName.trim() === "") {
    errors.fullName = "Add the patient's name.";
  }

  if (input.isChild) {
    const parentNames = (input.parentNames ?? [])
      .map((name) => name.trim())
      .filter((name) => name !== "");
    if (options.required && parentNames.length === 0) {
      errors.parentNames = "Add a parent's name.";
    } else if (parentNames.length > MAX_PARENT_NAMES) {
      errors.parentNames = `Add up to ${MAX_PARENT_NAMES} parents.`;
    } else if (parentNames.some((name) => name.length > MAX_PARENT_NAME_LENGTH)) {
      errors.parentNames = `Shorten each parent's name to ${MAX_PARENT_NAME_LENGTH} characters or fewer.`;
    }
  }

  const email = (input.email ?? "").trim();
  if (email === "") {
    if (options.required) {
      errors.email = "Add an email so you can reach this patient.";
    }
  } else if (email.length > MAX_PATIENT_EMAIL_LENGTH) {
    errors.email = `Shorten the email to ${MAX_PATIENT_EMAIL_LENGTH} characters or fewer.`;
  } else if (!isPatientEmail(email)) {
    errors.email = "Enter an email like name@example.com.";
  }

  const phone = (input.phone ?? "").trim();
  if (options.required && phone === "") {
    errors.phone = "Add a phone number so you can reach this patient.";
  } else if (phone.length > MAX_PATIENT_PHONE_LENGTH) {
    errors.phone = `Shorten the phone number to ${MAX_PATIENT_PHONE_LENGTH} characters or fewer.`;
  }

  const customDetails = input.customDetails ?? [];
  const hasBlankDetail = customDetails.some(
    (detail) => detail.label.trim() === "" || detail.value.trim() === "",
  );
  if (hasBlankDetail) {
    errors.customDetails = "Give each detail a label and a value.";
  } else if (customDetails.length > MAX_PATIENT_CUSTOM_DETAILS) {
    errors.customDetails = `Add up to ${MAX_PATIENT_CUSTOM_DETAILS} details.`;
  } else if (
    customDetails.some(
      (detail) => detail.label.trim().length > MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH,
    )
  ) {
    errors.customDetails = `Shorten each label to ${MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH} characters or fewer.`;
  } else if (
    customDetails.some(
      (detail) => detail.value.trim().length > MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH,
    )
  ) {
    errors.customDetails = `Shorten each value to ${MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH} characters or fewer.`;
  } else {
    const labels = new Set<string>();
    for (const detail of customDetails) {
      const label = detail.label.trim().toLowerCase();
      if (labels.has(label)) {
        errors.customDetails = "Each detail needs its own label.";
        break;
      }
      labels.add(label);
    }
  }

  return errors;
}

/** Builds the ordered list of shown, non-empty patient details to copy onto an invoice. */
export function invoicePatientDetails(
  patient: InvoicePatientDetailsSource,
): InvoicePatientDetail[] {
  const details: InvoicePatientDetail[] = [];

  if (patient.isChild && patient.parentNamesOnInvoice) {
    const names = patient.parentNames.map((name) => name.trim()).filter((name) => name !== "");
    if (names.length > 0) {
      details.push({
        id: "parents",
        label: names.length === 1 ? "Parent" : "Parents",
        value: names.join(", "),
      });
    }
  }

  const email = patient.email.trim();
  if (patient.emailOnInvoice && email !== "") {
    details.push({ id: "email", label: "Email", value: email });
  }

  const phone = patient.phone.trim();
  if (patient.phoneOnInvoice && phone !== "") {
    details.push({ id: "phone", label: "Phone", value: phone });
  }

  for (const detail of patient.customDetails) {
    if (!detail.showOnInvoice) continue;
    const label = detail.label.trim();
    const value = detail.value.trim();
    if (label !== "" && value !== "") {
      details.push({ id: detail.id, label, value });
    }
  }

  return details;
}

/** The patient information below the name and reason for visit, as a form holds it. */
export type PatientInfo = Omit<NormalisedPatientDetails, "fullName">;

/** A new patient's information: nothing filled in, nothing shown on invoices. */
export function emptyPatientInfo(): PatientInfo {
  return {
    isChild: false,
    parentNames: [""],
    parentNamesOnInvoice: false,
    email: "",
    emailOnInvoice: false,
    phone: "",
    phoneOnInvoice: false,
    customDetails: [],
  };
}

/** A saved patient's information, ready to edit. At least one parent entry, so a child always shows one field. */
export function patientInfoOf(patient: Patient): PatientInfo {
  return {
    isChild: patient.isChild,
    parentNames: patient.parentNames.length > 0 ? [...patient.parentNames] : [""],
    parentNamesOnInvoice: patient.parentNamesOnInvoice,
    email: patient.email,
    emailOnInvoice: patient.emailOnInvoice,
    phone: patient.phone,
    phoneOnInvoice: patient.phoneOnInvoice,
    customDetails: patient.customDetails.map((detail) => ({ ...detail })),
  };
}

/** The errors with `field`'s cleared, once it has been edited. */
export function withoutError(
  errors: PatientDetailsErrors,
  field: PatientDetailsErrorField,
): PatientDetailsErrors {
  if (errors[field] === undefined) return errors;
  const next = { ...errors };
  delete next[field];
  return next;
}

/**
 * Which form row an error belongs under: the first blank one, the first with a value
 * longer than its limit in `maxLengths` (one per column), or the first repeated label.
 */
export function patientDetailsErrorRow(
  rows: readonly string[][],
  message: string | undefined,
  maxLengths: readonly number[] = [],
): number | null {
  if (message === undefined) return null;
  const blank = rows.findIndex((values) => values.some((value) => value.trim() === ""));
  if (blank !== -1) return blank;
  const tooLong = rows.findIndex((values) =>
    values.some((value, column) => {
      const max = maxLengths[column];
      return max !== undefined && value.trim().length > max;
    }),
  );
  if (tooLong !== -1) return tooLong;
  const seen = new Set<string>();
  for (const [index, values] of rows.entries()) {
    const key = (values[0] ?? "").trim().toLowerCase();
    if (seen.has(key)) return index;
    seen.add(key);
  }
  return rows.length - 1;
}
