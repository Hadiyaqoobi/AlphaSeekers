import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { buildAccessControl } from "@/lib/security/permissions";

// A reference identifies an existing, individual address-verification record.
// No bulk assertion, inferred consent, notification setting change, or email send.
export const addressVerificationInput = z.object({
  email: z.string().trim().email().max(254),
  reference: z.string().trim().min(8).max(160),
  confirmed: z.literal("yes"),
});
export async function confirmAddress(actorId:string, input:z.infer<typeof addressVerificationInput>) {
  const parsed = addressVerificationInput.parse(input);
  return prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({where:{id:actorId}, select:{
      id:true,email:true,name:true,role:true,accessLevel:true,permissions:true,deactivatedAt:true,mustChangePassword:true
    }});
    if (!actor) return false;
    const access = buildAccessControl(actor);
    if (!access.isSuper || access.deactivated || access.mustChangePassword) return false;
    const user = await tx.user.findUnique({where:{email:parsed.email}, select:{id:true,email:true,approvedAt:true,role:true,deactivatedAt:true,mustChangePassword:true}});
    if (!user || !user.email || user.deactivatedAt || user.mustChangePassword || (!user.approvedAt && user.role!=="ADMIN")) return false;
    const changed=await tx.user.updateMany({where:{id:user.id,email:user.email,deactivatedAt:null,mustChangePassword:false,OR:[{approvedAt:{not:null}},{role:"ADMIN"}]},data:{
      announcementAdminVerifiedEmail:user.email,
      announcementAdminVerifiedAt:new Date(),
      announcementAdminVerifiedById:actor.id,
      announcementAdminVerificationRef:parsed.reference,
    }});
    if(changed.count!==1) return false;
    // Record atomically with the address confirmation. Never rewrite user preferences.
    await tx.auditLog.create({data:{actorId:actor.id,action:"announcement.address.confirm",targetType:"User",targetId:user.id,details:"Individual address verification recorded; notification preference unchanged."}});
    return true;
  });
}
