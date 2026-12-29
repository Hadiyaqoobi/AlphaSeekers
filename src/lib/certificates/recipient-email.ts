import { z } from "zod";
import { validateEmailStrict } from "@/lib/security/email";

// One literal mailbox only (never accepts multiple SMTP recipients or display names).
export const recipientEmailField = z.string().trim().max(254)
  .refine(value => value === "" || (z.email().safeParse(value).success && validateEmailStrict(value).ok), "Invalid recipient email")
  .optional().transform(value => value || null);
