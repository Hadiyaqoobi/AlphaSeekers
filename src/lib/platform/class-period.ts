import { z } from "zod";

export const CLASS_DATE_ORDER_ERROR = "End date cannot be before the start date.";

/** Date-only inputs map to UTC midnight for Prisma's PostgreSQL DATE type. */
export const classDateSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined; // PATCH: unchanged
    if (value === null || value === "") return null; // PATCH: clear
    if (/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) {
      const date = new Date(value + "T00:00:00.000Z");
      if (Number.isFinite(date.getTime()) && toClassDateString(date) === value) return date;
    }
    ctx.addIssue({ code: "custom", message: "Enter a valid date in YYYY-MM-DD format." });
    return z.NEVER;
  });

export function classDatesInOrder(startDate?: Date | null, endDate?: Date | null): boolean {
  return !startDate || !endDate || startDate.getTime() <= endDate.getTime();
}

export function toClassDateString(date?: Date | null): string | null {
  return date?.toISOString().slice(0, 10) ?? null;
}
