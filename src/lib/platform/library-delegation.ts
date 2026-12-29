import "server-only";
import { prisma } from "@/lib/prisma";
import { buildAccessControl, getAccessControl } from "@/lib/security/permissions";
import { canDelegateLibrary } from "./library-delegation-access";

const actorSelect = {
  id: true, email: true, name: true, role: true, accessLevel: true,
  permissions: true, deactivatedAt: true, mustChangePassword: true,
} as const;

export type LibraryDelegationResult = "granted" | "revoked" | "unchanged" | "forbidden" | "ineligible";

/** Restrict the directory surface to already-delegated manager accounts. */
export async function listLibraryManagers() {
  if (!canDelegateLibrary(await getAccessControl())) return null;
  return prisma.libraryManagerGrant.findMany({
    select: { userId: true, grantedAt: true, user: { select: { name: true, email: true, approvedAt: true, deactivatedAt: true, mustChangePassword: true, role: true } } },
    orderBy: [{ grantedAt: "desc" }, { userId: "desc" }],
  });
}

/**
 * Only the super-admin or an explicitly delegated staff principal can change
 * this scope. Re-read actor and target inside the transaction, and make the
 * change + audit atomic. No other privileges/roles are changed. For grants,
 * require an exact, active approved non-admin account; revoking an existing
 * grant remains possible even if the account is disabled/unapproved.
 */
export async function updateLibraryManager(email: string, intent: "grant" | "revoke"): Promise<LibraryDelegationResult> {
  const access = await getAccessControl();
  if (!access || !canDelegateLibrary(access)) return "forbidden";

  return prisma.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: access.userId }, select: actorSelect });
    if (!actor || !canDelegateLibrary(buildAccessControl(actor))) return "forbidden";
    const target = await tx.user.findUnique({
      where: { email },
      select: { id: true, role: true, approvedAt: true, deactivatedAt: true, mustChangePassword: true },
    });
    if (!target || target.id === actor.id) return "ineligible";
    if (intent === "grant" && (target.role === "ADMIN" || !target.approvedAt || target.deactivatedAt || target.mustChangePassword)) return "ineligible";

    let changed = false;
    if (intent === "grant") {
      const result = await tx.libraryManagerGrant.createMany({ data: [{ userId: target.id, grantedById: actor.id }], skipDuplicates: true });
      changed = result.count === 1;
    } else {
      const result = await tx.libraryManagerGrant.deleteMany({ where: { userId: target.id } });
      changed = result.count === 1;
    }
    if (!changed) return "unchanged";
    await tx.auditLog.create({ data: {
      actorId: actor.id, actorEmail: actor.email,
      action: `library.manager.${intent}`, targetType: "user", targetId: target.id,
      details: JSON.stringify({ scope: "library.edit", delegated: intent === "grant" }),
    } });
    return intent === "grant" ? "granted" : "revoked";
  }, { isolationLevel: "Serializable" });
}
