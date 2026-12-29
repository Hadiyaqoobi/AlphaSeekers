import { z } from "zod";
import { parseAchievementDate } from "./achievement-fields";

export function normaliseRecordingUrl(raw: string): string | null {
  if (raw.length > 1024) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const id = url.host === "youtu.be"
      ? /^\/([\w-]{11})\/?$/.exec(url.pathname)?.[1]
      : ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(url.host)
        ? url.pathname === "/watch" && url.searchParams.getAll("v").length === 1
          ? url.searchParams.get("v")
          : /^\/(?:live|shorts)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1]
        : null;
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
  } catch {
    return null;
  }
}

export const completedBookInput = z.strictObject({
  readingMonth: z.string().regex(/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/),
  bookTitle: z.string().trim().min(1).max(200),
  completionDate: z.string().transform(parseAchievementDate).pipe(z.date()),
  guestFirstName: z.string().trim().min(1).max(80),
  guestLastName: z.string().trim().min(1).max(80),
  guestProfession: z.string().trim().min(1).max(160),
  recordingUrl: z.string().trim().transform((raw, ctx) => {
    if (!raw) return null;
    const url = normaliseRecordingUrl(raw);
    if (!url) { ctx.addIssue({ code: "custom", message: "Invalid YouTube recording" }); return z.NEVER; }
    return url;
  }),
}).refine((book) => book.completionDate.toISOString().slice(0, 7) === book.readingMonth, {
  path: ["completionDate"], message: "Completion date must fall in the chosen reading month",
});

export const MAX_BOOK_PHOTO_BYTES = 512 * 1024;
export const MAX_BOOK_PHOTO_PIXELS = 1_048_576;

export function validateBookPhoto(bytes: Uint8Array, type: string): boolean {
  if (bytes.length < 33 || bytes.length > MAX_BOOK_PHOTO_BYTES || type !== "image/png") return false;
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!b.subarray(0,8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) ||
      b.readUInt32BE(8) !== 13 || b.subarray(12,16).toString() !== "IHDR") return false;
  const width = b.readUInt32BE(16), height = b.readUInt32BE(20);
  // Reject interlaced and >8 bit PNG before decoding (bounded inflate path).
  return width > 0 && height > 0 && width * height <= MAX_BOOK_PHOTO_PIXELS &&
    width <= 2048 && height <= 2048 && b[24] <= 8 && b[28] === 0;
}
