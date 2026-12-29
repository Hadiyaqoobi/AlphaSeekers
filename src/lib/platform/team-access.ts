import type { AccessControl } from "@/lib/security/permissions";

/** New privilege is opt-in, even for otherwise unrestricted legacy admins. */
export function canManageTeam(access: AccessControl | null): boolean {
  return Boolean(access?.isAdmin && !access.deactivated && !access.mustChangePassword &&
    (access.isSuper || access.permissions.has("team.manage")));
}
