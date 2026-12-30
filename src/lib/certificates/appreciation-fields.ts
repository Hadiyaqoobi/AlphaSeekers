import { z } from "zod";
import { recipientEmailField } from "./recipient-email";
import { formatCertificateName } from "./recipient-name";

export const APPRECIATION_FIELDS_LIMITS = {
  namePart: 80,
  reason: 1000,
  instructorName: 120,
} as const;

// No sample recipient, date, teacher, or stock reason belongs in a blank draft.
export const BLANK_APPRECIATION_DRAFT = Object.freeze({
  recipientEmail: "", recipientFirstName: "",
  recipientLastName: "",
  reason: "",
  awardDate: "",
  instructorName: "",
});

const singleLine = (max: number, min = 1) =>
  z.string().trim().min(min).max(max).refine(
    (value) => !/[\u0000-\u001f\u007f]/u.test(value),
    "Enter this field on one line",
  );

export function parseAppreciationAwardDate(value: string): Date | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

/** Text is never generated or silently truncated. Trim external whitespace and
 * normalize form line endings, but preserve the staff member's own wording. */
export const appreciationDraft = z.strictObject({
  recipientEmail: recipientEmailField,
  recipientFirstName: singleLine(APPRECIATION_FIELDS_LIMITS.namePart).transform(formatCertificateName),
  recipientLastName: singleLine(APPRECIATION_FIELDS_LIMITS.namePart).transform(formatCertificateName),
  reason: z.string()
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().min(1).max(APPRECIATION_FIELDS_LIMITS.reason))
    .refine((value) => !/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(value), "Remove unsupported control characters"),
  awardDate: z.string().transform(parseAppreciationAwardDate).pipe(z.date()),
  instructorName: singleLine(APPRECIATION_FIELDS_LIMITS.instructorName, 0).nullish().transform((value) => value || null),
});

export type AppreciationDraft = z.input<typeof appreciationDraft>;
export type ValidatedAppreciationDraft = z.output<typeof appreciationDraft>;
