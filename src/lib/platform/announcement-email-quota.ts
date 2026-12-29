import { prisma } from "@/lib/prisma";
import { bulkBudget } from "./announcements-policy";
/** Track every recipient attempt by this app when bulk emailing is enabled.
 * Do not alter ordinary SMTP behavior until operator explicitly configures bulk.
 * External mail sent outside this app is not observable; configuration must
 * leave external headroom. This reservation is conservative even on failure.
 */
export async function reserveOrdinaryEmail(count=1) {
  if (!bulkBudget(process.env)) return;
  const allowed=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(59283741)::text`;
    const since=new Date(Date.now()-86400000);
    const used=await tx.announcementEmailAttempt.count({where:{createdAt:{gte:since}}});
    if(used+count>Number(process.env.ANNOUNCEMENT_PROVIDER_DAILY_LIMIT)) return false;
    await tx.announcementEmailAttempt.createMany({data:Array.from({length:count},()=>({kind:"ORDINARY"}))});
    return true;
  });
  if (!allowed) throw new Error("Shared email quota reached; ordinary email held before SMTP");
}
