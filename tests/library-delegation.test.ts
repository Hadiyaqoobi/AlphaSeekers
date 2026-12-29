import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import en from "../messages/en.json";
import fa from "../messages/fa.json";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), findGrant: vi.fn(), list: vi.fn(), actorOrTarget: vi.fn(),
  create: vi.fn(), remove: vi.fn(), audit: vi.fn(), transaction: vi.fn(),
  session: vi.fn(), resource: vi.fn(), presign: vi.fn(), guest: vi.fn(), revalidate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/security/permissions", async (original) => ({
  ...await original<typeof import("@/lib/security/permissions")>(), getAccessControl: mocks.access,
}));
vi.mock("@/lib/security/session", async (original) => ({
  ...await original<typeof import("@/lib/security/session")>(), getSessionUser: mocks.session,
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    libraryManagerGrant: { findFirst: mocks.findGrant, findMany: mocks.list, createMany: mocks.create, deleteMany: mocks.remove },
    user: {findUnique: mocks.actorOrTarget}, auditLog: {create: mocks.audit},
    libraryGuest: {create: mocks.guest}, $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/platform/store", () => ({createLibraryResource:mocks.resource, listLibraryResources:vi.fn()}));
vi.mock("@/lib/integrations/r2", () => ({isR2Configured:()=>true,createPresignedUploadUrl:mocks.presign}));
vi.mock("@/lib/platform/library-private-invite", () => ({ LIBRARY_INVITE_ID:"test-invite" }));
import { buildAccessControl, can, permissionsForLevel } from "@/lib/security/permissions";
import { canDelegateLibrary, getLibraryManagementAccess } from "@/lib/platform/library-delegation-access";
import { listLibraryManagers, updateLibraryManager } from "@/lib/platform/library-delegation";
import { manageLibraryDelegation } from "@/app/[locale]/library/delegation-actions";
import { publishLibraryGuest } from "@/app/[locale]/library/community-actions";
import { POST as createResource } from "@/app/api/library/route";
import { POST as upload } from "@/app/api/uploads/presign/route";

const actor = {
  id:"staff", email:"staff@example.test", name:"Staff", role:"ADMIN" as const,
  accessLevel:"ADMIN", permissions:["library.edit","library.delegate"], deactivatedAt:null, mustChangePassword:false,
};
const manager = {
  id:"manager", email:"manager@example.test", name:"Manager", role:"STUDENT" as const,
  accessLevel:null, permissions:[], deactivatedAt:null, mustChangePassword:false, approvedAt:new Date(),
};
const form = (fields: Record<string,string>) => { const f=new FormData(); Object.entries(fields).forEach(([k,v])=>f.set(k,v)); return f; };
const req = (path: string,body:unknown) => new NextRequest(`https://example.test${path}`,{method:"POST",body:JSON.stringify(body),headers:{"Content-Type":"application/json"}});

beforeEach(() => {
 vi.resetAllMocks();
 mocks.access.mockResolvedValue(buildAccessControl(actor));
 mocks.session.mockResolvedValue({id:manager.id,role:manager.role,approved:true});
 mocks.transaction.mockImplementation(async fn=>fn({
   user:{findUnique:mocks.actorOrTarget}, libraryManagerGrant:{createMany:mocks.create,deleteMany:mocks.remove}, auditLog:{create:mocks.audit},
 }));
 mocks.actorOrTarget.mockResolvedValueOnce(actor).mockResolvedValueOnce(manager);
 mocks.create.mockResolvedValue({count:1}); mocks.remove.mockResolvedValue({count:1});
 mocks.resource.mockResolvedValue({id:"resource"}); mocks.presign.mockResolvedValue({uploadUrl:"https://example.test/synthetic",publicUrl:"https://example.test/synthetic"});
});
describe("Library-only delegation", () => {
 it("excludes explicit delegator and Team from all ordinary presets and legacy unrestricted admins", () => {
   for (const level of ["ADMIN","CONTENT_MANAGER","SUPPORT","MODERATOR","FINANCE"] as const) {
     expect(permissionsForLevel(level)).not.toContain("library.delegate");
     expect(permissionsForLevel(level)).not.toContain("team.manage");
   }
   expect(canDelegateLibrary(buildAccessControl({...actor,accessLevel:null,permissions:null}))).toBe(false);
   expect(canDelegateLibrary(buildAccessControl({...actor,permissions:["library.delegate"]}))).toBe(false);
   expect(canDelegateLibrary(buildAccessControl({...actor,accessLevel:"SUPER_ADMIN",permissions:[]}))).toBe(true);
   expect(canDelegateLibrary(buildAccessControl({...actor,deactivatedAt:new Date()}))).toBe(false);
   expect(canDelegateLibrary(buildAccessControl({...actor,mustChangePassword:true}))).toBe(false);
   expect(canDelegateLibrary(buildAccessControl(actor))).toBe(true);
   expect(Object.keys(en.library.delegation)).toEqual(Object.keys(fa.library.delegation));
 });
 it("grants only the narrow relation and audits in the same serializable transaction",async()=>{
   expect(await updateLibraryManager(manager.email,"grant")).toBe("granted");
   expect(mocks.create).toHaveBeenCalledWith({data:[{userId:manager.id,grantedById:actor.id}],skipDuplicates:true});
   expect(mocks.audit).toHaveBeenCalledWith({data:expect.objectContaining({action:"library.manager.grant",targetId:manager.id,actorId:actor.id})});
   expect(mocks.transaction.mock.calls[0][1]).toEqual({isolationLevel:"Serializable"});
   // No user.update in the transaction; an audit failure propagates for rollback.
   mocks.actorOrTarget.mockReset().mockResolvedValueOnce(actor).mockResolvedValueOnce(manager);
   mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
   await expect(updateLibraryManager(manager.email,"grant")).rejects.toThrow("audit unavailable");
 });
 it("rejects an unauthorized, disabled, revoked, or ordinary recipient as delegator",async()=>{
   mocks.access.mockResolvedValue(buildAccessControl(manager));
   expect(await listLibraryManagers()).toBeNull();
   expect(await updateLibraryManager(manager.email,"grant")).toBe("forbidden");
   expect(mocks.transaction).not.toHaveBeenCalled();
   expect(mocks.list).not.toHaveBeenCalled();
   mocks.access.mockResolvedValue(buildAccessControl(actor));
   mocks.actorOrTarget.mockReset().mockResolvedValueOnce({...actor,permissions:["library.edit"]});
   expect(await updateLibraryManager(manager.email,"grant")).toBe("forbidden");
   expect(mocks.create).not.toHaveBeenCalled();
 });
 it.each([{approvedAt:null},{deactivatedAt:new Date()},{mustChangePassword:true},{role:"ADMIN"},{id:actor.id}])("rejects ineligible targets %j",async(value)=>{
   mocks.actorOrTarget.mockReset().mockResolvedValueOnce(actor).mockResolvedValueOnce({...manager,...value});
   expect(await updateLibraryManager(manager.email,"grant")).toBe("ineligible");
   expect(mocks.create).not.toHaveBeenCalled();
   expect(mocks.audit).not.toHaveBeenCalled();
 });
 it("revokes even an inactive principal, audits once, and handles duplicate operations",async()=>{
   mocks.actorOrTarget.mockReset().mockResolvedValueOnce(actor).mockResolvedValueOnce({...manager,deactivatedAt:new Date()});
   expect(await updateLibraryManager(manager.email,"revoke")).toBe("revoked");
   expect(mocks.remove).toHaveBeenCalledWith({where:{userId:manager.id}});
   expect(mocks.audit).toHaveBeenCalledWith({data:expect.objectContaining({action:"library.manager.revoke"})});
   mocks.actorOrTarget.mockReset().mockResolvedValueOnce(actor).mockResolvedValueOnce(manager);
   mocks.create.mockResolvedValue({count:0});
   expect(await updateLibraryManager(manager.email,"grant")).toBe("unchanged");
   expect(mocks.audit).toHaveBeenCalledTimes(1);
 });
 it("requires matching confirmed email and rejects unauthorized direct actions",async()=>{
   await expect(manageLibraryDelegation("en",form({email:manager.email,confirmation:"wrong@example.test",intent:"grant",confirmed:"yes"}))).rejects.toThrow("delegationResult=invalid");
   expect(mocks.transaction).not.toHaveBeenCalled();
   mocks.access.mockResolvedValue(buildAccessControl(manager));
   await expect(manageLibraryDelegation("en",form({email:manager.email,confirmation:manager.email,intent:"grant",confirmed:"yes"}))).rejects.toThrow("/en/library");
   expect(mocks.transaction).not.toHaveBeenCalled();
 });
 it("honors a live scoped grant on library mutations and direct API, without role elevation; revocation immediately denies",async()=>{
   const access = buildAccessControl(manager);
   mocks.access.mockResolvedValue(access);
   mocks.findGrant.mockResolvedValue({userId:manager.id});
   expect(await getLibraryManagementAccess()).toBe(access);
   expect(mocks.findGrant).toHaveBeenCalledWith({where:{userId:manager.id,user:{role:{not:"ADMIN"},approvedAt:{not:null},deactivatedAt:null,mustChangePassword:false}},select:{userId:true}});
   expect(can(access,"users.edit")).toBe(false);
   expect(can(access,"announcements.publish")).toBe(false);
   expect(canDelegateLibrary(access)).toBe(false);
   const guest=form({firstName:"Synthetic",lastName:"Guest",bookTitle:"Example",confirmPublic:"yes"});
   await expect(publishLibraryGuest("en",guest)).rejects.toThrow("guestPublished");
   expect((await createResource(req("/api/library",{title:"Book",author:"Author",category:"Text",externalUrl:"https://example.test"}))).status).toBe(201);
   expect((await upload(req("/api/uploads/presign",{filename:"synthetic.png",contentType:"image/png",fileSize:1,purpose:"library"}))).status).toBe(200);
   mocks.findGrant.mockResolvedValue(null);
   expect(await getLibraryManagementAccess()).toBeNull();
   await expect(publishLibraryGuest("en",guest)).rejects.toThrow("/en/library");
   expect((await createResource(req("/api/library",{title:"Book",author:"Author",category:"Text",externalUrl:"https://example.test"}))).status).toBe(403);
   expect((await upload(req("/api/uploads/presign",{filename:"synthetic.png",contentType:"image/png",fileSize:1,purpose:"library"}))).status).toBe(403);
   expect(mocks.resource).toHaveBeenCalledTimes(1);
   expect(mocks.presign).toHaveBeenCalledTimes(1);
 });
 it("fails closed for disabled managers or unavailable grant store",async()=>{
   mocks.access.mockResolvedValue(buildAccessControl({...manager,deactivatedAt:new Date()}));
   expect(await getLibraryManagementAccess()).toBeNull();
   expect(mocks.findGrant).not.toHaveBeenCalled();
   mocks.access.mockResolvedValue(buildAccessControl(manager));
   mocks.findGrant.mockRejectedValueOnce(new Error("unavailable"));
   expect(await getLibraryManagementAccess()).toBeNull();
 });
});
