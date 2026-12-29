import "server-only";
import { prisma } from "@/lib/prisma";
import { can, getAccessControl, isSuper, type AccessControl } from "@/lib/security/permissions";
import { canManageLibraryCommunity } from "@/lib/platform/library-community-access";
import { requestCache } from "@/lib/security/request-cache";

/** Explicit grant only, even for unrestricted legacy ADMIN accounts. */
export function canDelegateLibrary(access: AccessControl | null): boolean {
  if (!access?.isAdmin || access.deactivated || access.mustChangePassword) return false;
  return isSuper(access) || (access.permissions.has("library.delegate") && can(access, "library.edit"));
}

/**
 * Dedicated Library guard; the recipient's general role and RBAC stay
 * unchanged. Check eligibility in the same live query as the grant. Existing
 * admin Library permissions are unchanged. Fail closed if grant storage is
 * unavailable, rather than exposing any private management actions.
 */
export const getLibraryManagementAccess = requestCache(async function getLibraryManagementAccess() {
  const access = await getAccessControl();
  if (canManageLibraryCommunity(access)) return access;
  if (!access || access.deactivated || access.mustChangePassword) return null;
  try {
    const grant = await prisma.libraryManagerGrant.findFirst({
      where: { userId: access.userId, user: {
        role: { not: "ADMIN" }, approvedAt: { not: null }, deactivatedAt: null, mustChangePassword: false,
      } },
      select: { userId: true },
    });
    return grant ? access : null;
  } catch {
    return null;
  }
});
