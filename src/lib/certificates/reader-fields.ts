import { z } from "zod";
import { recipientEmailField } from "./recipient-email";
import { formatCertificateName } from "./recipient-name";
import { parseAppreciationAwardDate } from "./appreciation-fields";
const field = (max: number) => z.string().trim().min(1).max(max).refine(
  v => !/[\u0000-\u001f\u007f]/u.test(v), "Single-line text required"
);
export const BLANK_READER_DRAFT = Object.freeze({
  recipientEmail: "", recipientFirstName: "", recipientLastName: "", bookTitle: "", authorName: "", readingMonth: "", awardDate: "",
});
export const readerDraft = z.strictObject({
  recipientEmail: recipientEmailField,
  recipientFirstName: field(80).transform(formatCertificateName), recipientLastName: field(80).transform(formatCertificateName), bookTitle: field(180), authorName: field(120),
  readingMonth: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
  awardDate: z.string().transform(parseAppreciationAwardDate).pipe(z.date()),
});
export type ValidatedReaderDraft = z.output<typeof readerDraft>;
