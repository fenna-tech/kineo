import { z } from "zod";
import { PATIENT_EMAIL_PATTERN } from "../patients/details";

/**
 * Extra details a practice keeps about a person (room, stay, contacts, monthly rate).
 * Mirrors the server's profile_details check. Error messages are plain UI copy and
 * never repeat what was typed.
 */

export const MAX_CONTACTS = 6;
export const MAX_MONTHLY_RATE_CENTS = 999_999_999_999;

export const stayKindSchema = z.enum(["long_term", "respite"]);
export type StayKind = z.infer<typeof stayKindSchema>;

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).optional();

export const profileContactSchema = z
  .object({
    id: z.uuid(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name for the contact.")
      .max(200, "Keep names to 200 characters or fewer."),
    relationship: optionalText(80, "Keep the relationship to 80 characters or fewer."),
    phone: optionalText(40, "Keep phone numbers to 40 characters or fewer."),
    email: z
      .string()
      .trim()
      .max(254, "Keep emails to 254 characters or fewer.")
      .refine((email) => email === "" || PATIENT_EMAIL_PATTERN.test(email), {
        message: "Enter an email like name@example.com.",
      })
      .optional(),
    poa: z.boolean().optional(),
    billTo: z.boolean().optional(),
  })
  .strict();

export const profileDetailsSchema = z
  .object({
    room: optionalText(20, "Keep the room to 20 characters or fewer."),
    wing: optionalText(40, "Keep the wing to 40 characters or fewer."),
    admittedOn: z.iso.date("Enter a date like 2026-11-04.").optional(),
    dischargedOn: z.iso.date("Enter a date like 2026-11-04.").optional(),
    stay: stayKindSchema.optional(),
    careLevel: optionalText(60, "Keep the care level to 60 characters or fewer."),
    dateOfBirth: z.iso.date("Enter a date like 2026-11-04.").optional(),
    fundingSource: optionalText(200, "Keep the funding source to 200 characters or fewer."),
    monthlyRateCents: z
      .int("Enter a whole number of cents.")
      .min(0, "The monthly rate can't be negative.")
      .max(MAX_MONTHLY_RATE_CENTS, "That monthly rate is too large.")
      .optional(),
    monthlyRateLabel: optionalText(80, "Keep the rate label to 80 characters or fewer."),
    contacts: z.array(profileContactSchema).max(MAX_CONTACTS, "Add up to 6 contacts.").optional(),
  })
  .strict()
  .superRefine((details, ctx) => {
    if (
      details.admittedOn !== undefined &&
      details.dischargedOn !== undefined &&
      details.dischargedOn < details.admittedOn
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["dischargedOn"],
        message: "Discharge date can't be before the admission date.",
      });
    }
    const contacts = details.contacts ?? [];
    if (new Set(contacts.map((contact) => contact.id.toLowerCase())).size !== contacts.length) {
      ctx.addIssue({
        code: "custom",
        path: ["contacts"],
        message: "Each contact needs its own id.",
      });
    }
    if (contacts.filter((contact) => contact.billTo === true).length > 1) {
      ctx.addIssue({
        code: "custom",
        path: ["contacts"],
        message: "Only one contact can be billed.",
      });
    }
  });

export type ProfileContact = z.infer<typeof profileContactSchema>;
export type ProfileDetails = z.infer<typeof profileDetailsSchema>;
