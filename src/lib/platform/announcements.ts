import { scheduleBackgroundDrain } from "@/lib/jobs/background-drain";
import { prisma } from "@/lib/prisma";
import { sendReservedAnnouncementEmail } from "@/lib/integrations/notifications";
import { announcementInput, eligible, bulkBudget, failureDisposition, initialSkipReason, validDeliveryDeadline, deliveryExpired } from "./announcements-policy";
import type { z } from "zod";

const userSelect = {id:true, email:true, announcementVerifiedEmail:true, announcementSubscribedEmail:true, notificationPrefs:true, deactivatedAt:true, approvedAt:true, role:true, mustChangePassword:true} as const;
export async function createDraft(input: z.infer<typeof announcementInput>, actorId: string) {
  return prisma.publishedAnnouncement.create({data:{...input, meetingAt:input.meetingAt ? new Date(input.meetingAt):null, createdById:actorId}});
}
export async function previewAudience() {
  const users=await prisma.user.findMany({select:userSelect});
  const count=users.filter(eligible).length;
  return {eligible:count, skipped:users.length-count, unverified:users.filter(u=>!u.announcementVerifiedEmail || u.email!==u.announcementVerifiedEmail).length, emailEnabled:bulkBudget(process.env)>0};
}
export async function publish(id:string) {
  const result=await prisma.$transaction(async tx=>{
    // Exactly one transaction can change draft to published. Snapshot is created
    // in same transaction, so there is no published-without-ledger failure window.
    const item=await tx.publishedAnnouncement.findUnique({where:{id}});
    if (!item) return null;
    if (item.publishedAt || item.withdrawnAt) return item;
    if (item.kind==="MEETING" && (!item.meetingAt || item.meetingAt<=new Date())) throw new Error("Meeting time has passed");
    const claimed=await tx.publishedAnnouncement.updateMany({where:{id,publishedAt:null,withdrawnAt:null},data:{publishedAt:new Date()}});
    if (claimed.count!==1) return tx.publishedAnnouncement.findUnique({where:{id}});
    const users=await tx.user.findMany({select:userSelect});
    if(users.length) await tx.announcementRecipient.createMany({data:users.map(u=>({
      announcementId:id,userId:u.id,status:eligible(u)?"QUEUED":"SKIPPED",detail:eligible(u)?null:initialSkipReason
    })),skipDuplicates:true});
    return tx.publishedAnnouncement.findUnique({where:{id}});
  });
  // Recipient rows are durable; the ordinary background kick is best effort
  // and the cron worker remains the recovery backstop after a restart.
  if(result?.publishedAt && !result.withdrawnAt && bulkBudget(process.env)>0) scheduleBackgroundDrain();
  return result;
}
export async function withdraw(id:string){
  return prisma.$transaction(async tx=>{
    // Serializes with claims. Claimed/in-flight sends may already be accepted;
    // do not pretend those were cancelled or overwrite their eventual result.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(59283741)::text`;
    const changed=await tx.publishedAnnouncement.updateMany({where:{id,publishedAt:{not:null},withdrawnAt:null},data:{withdrawnAt:new Date()}});
    if(changed.count) await tx.announcementRecipient.updateMany({where:{announcementId:id,status:"QUEUED"},data:{status:"SKIPPED",detail:"Announcement withdrawn"}});
    return tx.publishedAnnouncement.findUnique({where:{id}});
  });
}
export async function adminAnnouncements(){
  return prisma.publishedAnnouncement.findMany({orderBy:{createdAt:"desc"},take:50,include:{recipients:{select:{status:true}}}});
}
export async function publishedAnnouncements(){
  return prisma.publishedAnnouncement.findMany({where:{publishedAt:{not:null},withdrawnAt:null},orderBy:{publishedAt:"desc"},take:100,select:{id:true,title:true,body:true,kind:true,link:true,meetingAt:true,publishedAt:true}});
}
async function claimAttempt(budget:number){
  return prisma.$transaction(async tx=>{
    // Serialize claims across web and worker replicas. Rolling 24h attempt
    // reservations remain counted even if the worker crashes after claiming.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(59283741)::text`;
    const since=new Date(Date.now()-86400000);
    if(await tx.announcementEmailAttempt.count({where:{createdAt:{gte:since},kind:"BULK"}})>=budget) return null;
    if(await tx.announcementEmailAttempt.count({where:{createdAt:{gte:since}}})>=Number(process.env.ANNOUNCEMENT_PROVIDER_DAILY_LIMIT)) return null;
    const candidate=await tx.announcementRecipient.findFirst({where:{status:"QUEUED",nextAttemptAt:{lte:new Date()},announcement:{withdrawnAt:null}},orderBy:{nextAttemptAt:"asc"},include:{announcement:true}});
    if(!candidate) return null;
    const changed=await tx.announcementRecipient.updateMany({where:{id:candidate.id,status:"QUEUED"},data:{status:"SENDING",claimedAt:new Date(),attempts:{increment:1}}});
    if(!changed.count) return null;
    await tx.announcementEmailAttempt.create({data:{}});
    return candidate;
  });
}
export async function drainAnnouncementEmails(send=sendReservedAnnouncementEmail): Promise<number>{
  const budget=bulkBudget(process.env);
  if(!budget) return 0;
  // Quota attempts contain no user data and are used only for rolling 24h limits.
  await prisma.announcementEmailAttempt.deleteMany({where:{createdAt:{lt:new Date(Date.now()-48*60*60_000)}}});
  // Crash after SMTP submission is ambiguous: never silently resend.
  await prisma.announcementRecipient.updateMany({where:{status:"SENDING",claimedAt:{lt:new Date(Date.now()-15*60_000)}},data:{status:"UNCERTAIN",detail:"Interrupted delivery; manual review required"}});
  let processed=0;
  for(let i=0;i<5;i++){
    const row=await claimAttempt(budget);
    if(!row) break;
    processed++;
    const user=row.userId ? await prisma.user.findUnique({where:{id:row.userId},select:userSelect}) : null;
    const live=await prisma.publishedAnnouncement.findUnique({where:{id:row.announcementId},select:{withdrawnAt:true,emailDeliveryDeadline:true,meetingAt:true,kind:true}});
    if(!eligible(user) || !user || !live || live.withdrawnAt || deliveryExpired(live.emailDeliveryDeadline,live.meetingAt,live.kind)){
      await prisma.announcementRecipient.updateMany({where:{id:row.id,status:"SENDING"},data:{status:"SKIPPED",detail:"No longer eligible, meeting elapsed or announcement withdrawn"}}); continue;
    }
    try{
      const a=row.announcement;
      await send(user.email,a.title,[a.body,a.meetingAt ? a.meetingAt.toISOString() : "",a.link??""].filter(Boolean).join("\n\n"));
    }catch(e){
      await prisma.$transaction(async tx=>{
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(59283741)::text`;
        const current=await tx.publishedAnnouncement.findUnique({where:{id:row.announcementId},select:{withdrawnAt:true}});
        const disposition=failureDisposition(e,row.attempts+1);
        const status=disposition==="QUEUED" && current?.withdrawnAt ? "SKIPPED" : disposition;
        await tx.announcementRecipient.updateMany({where:{id:row.id,status:"SENDING"},data:{status,nextAttemptAt:new Date(Date.now()+60000*2**row.attempts),detail:status==="UNCERTAIN"?"Delivery uncertain; review manually":status==="SKIPPED"?"Announcement withdrawn":"SMTP rejected delivery"}});
      });
      continue;
    }
    await prisma.announcementRecipient.updateMany({where:{id:row.id,status:"SENDING"},data:{status:"SENT",detail:null}});
  }
  return processed;
}

/** Short follow-up for an eligible queued item. Held quota and distant retries
 * deliberately return null, leaving the hourly cron recovery backstop. */
export async function nextAnnouncementWakeMs(maxDelayMs=5*60_000): Promise<number|null>{
  const budget=bulkBudget(process.env);
  if(!budget)return null;
  const next=await prisma.announcementRecipient.findFirst({where:{status:"QUEUED",announcement:{withdrawnAt:null}},select:{nextAttemptAt:true},orderBy:{nextAttemptAt:"asc"}});
  if(!next)return null;
  const since=new Date(Date.now()-86400000);
  const [bulk,total]=await Promise.all([
    prisma.announcementEmailAttempt.count({where:{createdAt:{gte:since},kind:"BULK"}}),
    prisma.announcementEmailAttempt.count({where:{createdAt:{gte:since}}}),
  ]);
  if(bulk>=budget || total>=Number(process.env.ANNOUNCEMENT_PROVIDER_DAILY_LIMIT))return null;
  const wait=Math.max(0,next.nextAttemptAt.getTime()-Date.now());
  return wait<=maxDelayMs ? Math.max(2000,wait+1000) : null;
}

/** Only member-initiated, exact-address verified subscriptions; never opt anyone in administratively. */
export async function setAnnouncementSubscription(userId:string, subscribe:boolean): Promise<boolean> {
  if(!subscribe) {
    await prisma.user.updateMany({where:{id:userId},data:{announcementSubscribedEmail:null}});
    return true;
  }
  const current=await prisma.user.findUnique({where:{id:userId},select:userSelect});
  if(!current || !eligible({...current,announcementSubscribedEmail:current.email})) return false;
  const result=await prisma.user.updateMany({where:{id:userId,email:current.email,announcementVerifiedEmail:current.email,notificationPrefs:current.notificationPrefs,deactivatedAt:null,mustChangePassword:false,OR:[{role:"ADMIN"},{approvedAt:{not:null}}]},data:{announcementSubscribedEmail:current.email}});
  return result.count===1;
}

/** Explicit admin refresh, same ledger, never retries attempted or other terminal recipients. */
export async function queueSupplement(id:string, deadline:Date): Promise<number> {
  if(!bulkBudget(process.env) || !validDeliveryDeadline(deadline)) throw new Error("Delivery disabled or invalid cutoff");
  const count=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(59283741)::text`;
    const item=await tx.publishedAnnouncement.findUnique({where:{id}});
    if(!item?.publishedAt || item.withdrawnAt || (item.emailDeliveryDeadline && item.emailDeliveryDeadline.getTime()!==deadline.getTime()) || deliveryExpired(deadline,item.meetingAt,item.kind)) throw new Error("Invalid announcement or cutoff");
    if(!item.emailDeliveryDeadline) await tx.publishedAnnouncement.update({where:{id},data:{emailDeliveryDeadline:deadline}});
    const candidates=await tx.announcementRecipient.findMany({where:{announcementId:id,userId:{not:null},status:"SKIPPED",attempts:0,detail:initialSkipReason},select:{id:true,user:{select:userSelect}}});
    const ids=candidates.filter(row=>eligible(row.user)).map(row=>row.id);
    if(!ids.length) return 0;
    const result=await tx.announcementRecipient.updateMany({where:{id:{in:ids},announcementId:id,status:"SKIPPED",attempts:0,detail:initialSkipReason},data:{status:"QUEUED",detail:null,nextAttemptAt:new Date()}});
    return result.count;
  });
  if(count) scheduleBackgroundDrain();
  return count;
}
