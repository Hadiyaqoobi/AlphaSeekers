import { beforeEach, describe, expect, it, vi } from "vitest";
const h=vi.hoisted(()=>({findUnique:vi.fn(),updateMany:vi.fn(),audit:vi.fn(),tx:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:h.tx}}));
vi.mock("@/lib/security/permissions",()=>({buildAccessControl:(a:any)=>({isSuper:a.role==="ADMIN"&&a.accessLevel==="SUPER_ADMIN",deactivated:!!a.deactivatedAt,mustChangePassword:a.mustChangePassword})}));
import { addressVerificationInput, confirmAddress } from "@/lib/platform/admin-address-verification";
const actor={id:"super",email:"admin@example.test",role:"ADMIN",accessLevel:"SUPER_ADMIN",deactivatedAt:null,mustChangePassword:false};
const target={id:"u1",email:"student@example.test",role:"STUDENT",approvedAt:new Date(),deactivatedAt:null,mustChangePassword:false};
const record={email:target.email,reference:"record-test-001",confirmed:"yes" as const};
beforeEach(()=>{
 vi.resetAllMocks();
 h.tx.mockImplementation(fn=>fn({user:{findUnique:h.findUnique,updateMany:h.updateMany},auditLog:{create:h.audit}}));
 h.findUnique.mockResolvedValueOnce(actor).mockResolvedValueOnce(target);
 h.updateMany.mockResolvedValue({count:1});
 h.audit.mockResolvedValue({});
});
describe("administrator address confirmation",()=>{
 it("requires documented individual confirmation",()=>{
  expect(addressVerificationInput.safeParse({...record,reference:""}).success).toBe(false);
  expect(addressVerificationInput.safeParse({...record,confirmed:"no"}).success).toBe(false);
  expect(addressVerificationInput.safeParse({...record,email:"not-an-address"}).success).toBe(false);
 });
 it("records exact address and provenance, never changes recipient preference",async()=>{
  expect(await confirmAddress(actor.id,record)).toBe(true);
  const update=h.updateMany.mock.calls[0][0];
  expect(update.where).toMatchObject({id:target.id,email:target.email});
  expect(Object.keys(update.data).sort()).toEqual(["announcementAdminVerificationRef","announcementAdminVerifiedAt","announcementAdminVerifiedById","announcementAdminVerifiedEmail"].sort());
  expect(update.data.announcementAdminVerificationRef).toBe(record.reference);
  expect(h.audit).toHaveBeenCalledWith({data:expect.objectContaining({actorId:actor.id,targetId:target.id,action:"announcement.address.confirm"})});
 });
 it("denies non-super admin",async()=>{
  h.findUnique.mockReset().mockResolvedValueOnce({...actor,accessLevel:"ADMIN"});
  expect(await confirmAddress(actor.id,record)).toBe(false);
  expect(h.updateMany).not.toHaveBeenCalled();
 });
 it("denies disabled super admin",async()=>{
  h.findUnique.mockReset().mockResolvedValueOnce({...actor,deactivatedAt:new Date()});
  expect(await confirmAddress(actor.id,record)).toBe(false);
  expect(h.updateMany).not.toHaveBeenCalled();
 });
 it("does not record confirmation if address changed during write",async()=>{
  h.updateMany.mockResolvedValueOnce({count:0});
  expect(await confirmAddress(actor.id,record)).toBe(false);
  expect(h.audit).not.toHaveBeenCalled();
 });
 it("fails if audit write fails",async()=>{
  h.audit.mockRejectedValueOnce(new Error("audit unavailable"));
  await expect(confirmAddress(actor.id,record)).rejects.toThrow("audit unavailable");
 });
});
