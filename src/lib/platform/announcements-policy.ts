import { z } from "zod";
const https = z.string().trim().max(2048).url().refine(v => {
  try {const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password;} catch { return false; }
}, "HTTPS link required");
function isMeet(value:string):boolean {try{return new URL(value).hostname==="meet.google.com";}catch{return false;}}
export const announcementInput = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(3).max(4000),
  kind: z.enum(["ANNOUNCEMENT", "MEETING"]),
  link: https.optional(),
  meetingAt: z.string().datetime({ offset: true }).optional(),
}).superRefine((input, ctx) => {
  if (input.kind === "MEETING") {
    if (!input.link || !isMeet(input.link)) ctx.addIssue({code:"custom",path:["link"],message:"Google Meet link required"});
    if (!input.meetingAt || new Date(input.meetingAt).getTime() <= Date.now()) ctx.addIssue({code:"custom",path:["meetingAt"],message:"Future meeting time required"});
  } else if (input.meetingAt) ctx.addIssue({code:"custom",path:["meetingAt"],message:"Meeting time is only applicable to meetings"});
});
export type RecipientUser = { email: string; announcementVerifiedEmail: string|null; announcementAdminVerifiedEmail?: string|null; announcementAdminVerifiedAt?: Date|null; announcementAdminVerifiedById?: string|null; announcementAdminVerificationRef?: string|null; notificationPrefs: string|null; deactivatedAt: Date|null; approvedAt: Date|null; role: string; mustChangePassword: boolean };
export function hasVerifiedAddress(user: RecipientUser): boolean {
  return Boolean(user.email && (user.announcementVerifiedEmail === user.email ||
    (user.announcementAdminVerifiedEmail === user.email && user.announcementAdminVerifiedAt &&
      user.announcementAdminVerifiedById && user.announcementAdminVerificationRef)));
}
export function eligible(user: RecipientUser | null): boolean {
  if (!user || user.deactivatedAt || user.mustChangePassword || (!user.approvedAt && user.role !== "ADMIN") || !hasVerifiedAddress(user)) return false;
  if (!z.string().email().safeParse(user.email).success) return false;
  // Bulk updates require explicit email permission; legacy defaults remain available for ordinary notifications.
  try { return JSON.parse(user.notificationPrefs ?? "{}")?.email === true; } catch { return false; }
}
export function bulkBudget(env: Record<string, string | undefined>): number {
  if (env.ANNOUNCEMENT_EMAIL_ENABLED !== "true") return 0;
  const limit = Number(env.ANNOUNCEMENT_PROVIDER_DAILY_LIMIT);
  const reserve = Number(env.ANNOUNCEMENT_ORDINARY_DAILY_RESERVE);
  if (!Number.isSafeInteger(limit) || !Number.isSafeInteger(reserve) || reserve < 1 || limit <= reserve) return 0;
  return Math.min(limit - reserve, 1000);
}
export function failureDisposition(error: unknown, attempts: number): "QUEUED" | "FAILED" | "UNCERTAIN" {
  const e = error as { responseCode?: unknown; command?: unknown };
  // Only explicit rejection before acceptance is safe to retry. An ambiguous
  // network failure may have occurred after SMTP accepted the message.
  if (typeof e?.responseCode === "number" && e.responseCode >= 400 && e.responseCode < 500) return attempts < 3 ? "QUEUED" : "FAILED";
  if (typeof e?.responseCode === "number" && e.responseCode >= 500 && e.responseCode < 600) return "FAILED";
  return "UNCERTAIN";
}
