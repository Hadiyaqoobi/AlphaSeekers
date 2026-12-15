import { can, type AccessControl } from "@/lib/security/permissions";

export function achievementAccess(access: AccessControl | null) {
  const view = Boolean(access?.isAdmin && !access.mustChangePassword && can(access, "content.view"));
  const edit = view && can(access, "content.edit");

  return {
    view,
    create: view && can(access, "content.create"),
    edit,
    // Existing editors and moderators may publish or withdraw Achievements.
    // Publishing still requires a separate consent confirmation per entry.
    publish: view && (edit || can(access, "content.moderate")),
  };
}
