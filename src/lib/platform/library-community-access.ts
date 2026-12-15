import { can, type AccessControl } from "@/lib/security/permissions";

export function canManageLibraryCommunity(access: AccessControl | null) {
  return Boolean(access?.isAdmin && !access.mustChangePassword && can(access, "library.edit"));
}
