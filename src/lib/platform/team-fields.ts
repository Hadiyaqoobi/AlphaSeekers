import { z } from "zod";

const privateContact = /[\w.+-]+@[\w.-]+\.[\w-]{2,}|(?:\+?\d[\d .()/-]{7,}\d)/u;
const text = (max: number, multiline = false) => z.string().trim().min(1).max(max)
  .refine(v => !(multiline ? /[\u0000-\u0008\u000b-\u001f\u007f]/u : /[\u0000-\u001f\u007f]/u).test(v))
  .refine(v => !privateContact.test(v), "Do not include private contact details");
export const teamFields = z.strictObject({
  name: text(120), nameDari: text(120), role: text(160), roleDari: text(160),
  bio: text(3000, true), bioDari: text(3000, true),
  order: z.string().regex(/^\d{1,4}$/).transform(Number).pipe(z.number().int().min(1).max(1000)),
});
export type TeamFields = z.output<typeof teamFields>;
export const teamId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const teamVersion = z.string().regex(/^\d{1,9}$/).transform(Number).pipe(z.number().int().min(0));
