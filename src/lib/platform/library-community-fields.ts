import { z } from "zod";

export const libraryGuestInput = z.strictObject({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  bookTitle: z.string().trim().min(1).max(200),
});

// Store only the canonical invite, not copy/share or tracking parameters.
export function normaliseLibraryWhatsappInvite(value: string): string | null {
  if (value.length > 512) return null;
  try {
    const url = new URL(value.trim());
    if (url.origin !== "https://chat.whatsapp.com" || url.username || url.password) return null;
    const code = /^\/([A-Za-z0-9]{22})\/?$/.exec(url.pathname)?.[1];
    return code ? `https://chat.whatsapp.com/${code}` : null;
  } catch {
    return null;
  }
}

export const LIBRARY_GUEST_DISCLOSURE_COUNT = 6;
export type PublicLibraryGuest = { id: string; firstName: string; lastName: string; bookTitle: string };
