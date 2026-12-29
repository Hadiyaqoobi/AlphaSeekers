import "server-only";

import { normaliseLibraryWhatsappInvite } from "@/lib/platform/library-community-fields";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/security/session";

export const LIBRARY_INVITE_ID = "library-whatsapp";

// Recheck the database on every request; session claims may be stale after
// an account is deactivated, deleted, or loses approval.
async function eligibleMember() {
  const user = await getSessionUser();
  if (!user) return false;
  try {
    return Boolean(await prisma.user.findFirst({
      where: { id: user.id, deactivatedAt: null, mustChangePassword: false,
        OR: [{ role: "ADMIN" }, { approvedAt: { not: null } }] },
      select: { id: true },
    }));
  } catch {
    return false;
  }
}

// No URL is read or serialized for the ordinary Library page, even signed in.
// It only needs to know whether or not to offer the authenticated redirect.
export async function hasLibraryInvite() {
  if (!(await eligibleMember())) return false;
  try {
    return Boolean(await prisma.libraryPrivateInvite.findUnique({
      where: { id: LIBRARY_INVITE_ID }, select: { id: true },
    }));
  } catch {
    return false;
  }
}

export async function resolveLibraryInvite() {
  if (!(await eligibleMember())) return { signedIn: false, url: null };

  try {
    const invite = await prisma.libraryPrivateInvite.findUnique({
      where: { id: LIBRARY_INVITE_ID }, select: { url: true },
    });
    return { signedIn: true, url: invite ? normaliseLibraryWhatsappInvite(invite.url) : null };
  } catch {
    return { signedIn: true, url: null };
  }
}
