import "server-only";

import { normaliseLibraryWhatsappInvite } from "@/lib/platform/library-community-fields";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/security/session";

export const LIBRARY_INVITE_ID = "library-whatsapp";

// No URL is read or serialized for the ordinary Library page, even signed in.
// It only needs to know whether or not to offer the authenticated redirect.
export async function hasLibraryInvite() {
  if (!(await getSessionUser())) return false;
  try {
    return Boolean(await prisma.libraryPrivateInvite.findUnique({
      where: { id: LIBRARY_INVITE_ID }, select: { id: true },
    }));
  } catch {
    return false;
  }
}

export async function resolveLibraryInvite() {
  if (!(await getSessionUser())) return { signedIn: false, url: null };

  try {
    const invite = await prisma.libraryPrivateInvite.findUnique({
      where: { id: LIBRARY_INVITE_ID }, select: { url: true },
    });
    return { signedIn: true, url: invite ? normaliseLibraryWhatsappInvite(invite.url) : null };
  } catch {
    return { signedIn: true, url: null };
  }
}
