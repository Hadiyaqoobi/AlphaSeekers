/** Disposable Postgres only; never run against a production connection. */
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/security/session";
const state = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/session", async (original) => ({
  ...await original<typeof import("@/lib/security/session")>(),
  getSessionUser: vi.fn(async () => state.user),
}));
import { prisma } from "@/lib/prisma";
import { updateLibraryManager } from "@/lib/platform/library-delegation";
import { getLibraryManagementAccess } from "@/lib/platform/library-delegation-access";
import { getAccessControl, can } from "@/lib/security/permissions";

const d = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
d("Library manager database lifecycle", () => {
  it("grants/revokes atomically, preserves account fields and cascades deletion", async () => {
    const nonce = randomUUID();
    const ids: string[] = [];
    try {
      const staff = await prisma.user.create({data:{email:`libdelegation-${nonce}-staff@example.test`,name:"Synthetic delegator",role:"ADMIN",accessLevel:"ADMIN",permissions:["library.edit","library.delegate"],approvedAt:new Date()}});
      ids.push(staff.id);
      const learner = await prisma.user.create({data:{email:`libdelegation-${nonce}-learner@example.test`,name:"Synthetic manager",role:"STUDENT",permissions:[],approvedAt:new Date()}});
      ids.push(learner.id);
      const as = (u: {id:string; role:SessionUser["role"]}) => {state.user={id:u.id,role:u.role,approved:true};};
      as(staff);
      expect(await updateLibraryManager(learner.email,"grant")).toBe("granted");
      expect(await updateLibraryManager(learner.email,"grant")).toBe("unchanged");
      expect(await prisma.auditLog.count({where:{actorId:staff.id,targetId:learner.id,action:"library.manager.grant"}})).toBe(1);
      const unchanged = await prisma.user.findUniqueOrThrow({where:{id:learner.id}});
      expect(unchanged.role).toBe("STUDENT");
      expect(unchanged.permissions).toEqual([]);
      expect(unchanged.accessLevel).toBeNull();
      as(learner);
      expect(await getLibraryManagementAccess()).not.toBeNull();
      expect(can(await getAccessControl(),"users.edit")).toBe(false);
      expect(await updateLibraryManager(staff.email,"grant")).toBe("forbidden");
      await prisma.user.update({where:{id:learner.id},data:{approvedAt:null}});
      expect(await getLibraryManagementAccess()).toBeNull();
      await prisma.user.update({where:{id:learner.id},data:{approvedAt:new Date(),deactivatedAt:new Date()}});
      expect(await getLibraryManagementAccess()).toBeNull();
      as(staff);
      expect(await updateLibraryManager(learner.email,"revoke")).toBe("revoked");
      await prisma.user.update({where:{id:learner.id},data:{deactivatedAt:null}});
      as(learner);
      expect(await getLibraryManagementAccess()).toBeNull();
      as(staff);
      expect(await updateLibraryManager(learner.email,"grant")).toBe("granted");
      await prisma.user.delete({where:{id:learner.id}});
      expect(await prisma.libraryManagerGrant.findUnique({where:{userId:learner.id}})).toBeNull();
    } finally {
      state.user=null;
      await prisma.auditLog.deleteMany({where:{actorId:{in:ids}}});
      await prisma.user.deleteMany({where:{id:{in:ids}}});
    }
  });
});
