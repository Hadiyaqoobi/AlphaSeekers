import { z } from "zod";

const DRIVE_ID = /^[A-Za-z0-9_-]{6,180}$/;
const DRIVE_PATH = /^\/file\/d\/([A-Za-z0-9_-]{6,180})(?:\/(?:view|preview))?\/?$/;

/** No embedding/fetching and no folders, attachments, or auto-sharing. Keep a
 * valid Drive resource key when the owner has set one on the shared file. */
export function normaliseAchievementDriveUrl(value: string): string | null {
  if (value.length > 1_024) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.host !== "drive.google.com" || url.username || url.password) {
      return null;
    }

    const ids = url.searchParams.getAll("id");
    const id = DRIVE_PATH.exec(url.pathname)?.[1] ??
      (url.pathname === "/open" && ids.length === 1 ? ids[0] : null);
    if (!id || !DRIVE_ID.test(id)) return null;

    const normalised = new URL(`https://drive.google.com/file/d/${id}/view`);
    const keys = url.searchParams.getAll("resourcekey");
    if (keys.length > 1 || (keys.length === 1 && !DRIVE_ID.test(keys[0]))) return null;
    if (keys.length === 1) normalised.searchParams.set("resourcekey", keys[0]);
    return normalised.href;
  } catch {
    return null;
  }
}

export function parseAchievementDate(value: string): Date | null {
  if (!/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

export const achievementDraft = z.strictObject({
  title: z.string().trim().min(1).max(140),
  className: z.string().trim().min(1).max(120),
  teacherDisplayName: z.string().trim().min(1).max(120),
  studentDisplayName: z.string().trim().min(1).max(120),
  achievementDate: z.string().transform(parseAchievementDate).pipe(z.date()),
  driveUrl: z.string().trim().transform(normaliseAchievementDriveUrl).pipe(z.string()),
});

export type AchievementStatusUpdate = "publish" | "unpublish";

export function achievementPublication(action: AchievementStatusUpdate, consent: boolean, now: Date) {
  if (action === "unpublish") return { publishedAt: null, consentConfirmedAt: null };
  if (!consent) return null;
  return { publishedAt: now, consentConfirmedAt: now };
}

export type PublicAchievement = {
  id: string;
  title: string;
  className: string;
  teacherDisplayName: string;
  studentDisplayName: string;
  achievementDate: Date;
  driveUrl: string;
};
