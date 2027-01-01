import { afterAll,beforeEach,describe,expect,it,vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { reserveOrdinaryEmail } from "@/lib/platform/announcement-email-quota";
import { createDraft,publish,drainAnnouncementEmails,publishedAnnouncements,withdraw,nextAnnouncementWakeMs,refreshSkippedRecipients } from "@/lib/platform/announcements";
// Run only against a disposable local database; cleanup clears the shared quota ledger.
const enabled=process.env.RUN_DB_TESTS==="1" && process.env.ALLOW_SYNTHETIC_ANNOUNCEMENT_TESTS==="1" && /^(postgresql|postgres):\/\/[^/]*@(?:127\.0\.0\.1|localhost):[0-9]+\//.test(process.env.DATABASE_URL??"");
const d=enabled?describe:describe.skip;
import { drainOnce,registerHandler } from "@/lib/jobs/worker";
import { enqueue } from "@/lib/jobs/queue";
const actor="announcement-synthetic-test";
async function cleanup(){
  await prisma.job.deleteMany({where:{type:"synthetic_announcement_priority"}});
  await prisma.auditLog.deleteMany({where:{actorId:actor,action:"announcement.refresh_recipients"}});
  await prisma.publishedAnnouncement.deleteMany({where:{createdById:actor}});
  await prisma.announcementEmailAttempt.deleteMany();
  await prisma.user.deleteMany({where:{email:{startsWith:"announce-test+"}}});
}
async function user(name:string,override:Record<string,unknown>={}){
 const email=`announce-test+${name}@example.test`;
 return prisma.user.create({data:{name,email,role:"STUDENT",approvedAt:new Date(),announcementVerifiedEmail:email,notificationPrefs:'{"email":true}',...override}});
}
d("announcement synthetic database workflow",()=>{
 beforeEach(async()=>{await cleanup();vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","true");vi.stubEnv("ANNOUNCEMENT_PROVIDER_DAILY_LIMIT","10");vi.stubEnv("ANNOUNCEMENT_ORDINARY_DAILY_RESERVE","9");});
 afterAll(async()=>{await cleanup();vi.unstubAllEnvs();});
 it("publishes once, snapshots users, skips opt-outs, limits attempts, holds uncertain delivery",async()=>{
  const a=await user("a"),b=await user("b"),c=await user("c",{announcementVerifiedEmail:null});
  const item=await createDraft({title:"Synthetic",body:"Test only",kind:"ANNOUNCEMENT"},actor);
  expect((await publishedAnnouncements()).some(x=>x.id===item.id)).toBe(false);
  await Promise.all([publish(item.id),publish(item.id)]);
  expect(await prisma.announcementRecipient.count({where:{announcementId:item.id,userId:a.id}})).toBe(1);
  expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:c.id}}})).toMatchObject({status:"SKIPPED"});
  expect((await publishedAnnouncements()).some(x=>x.id===item.id)).toBe(true);
  // Make only a immediately due; b is now opted out and will be due later.
  await prisma.announcementRecipient.updateMany({where:{announcementId:item.id,userId:b.id},data:{nextAttemptAt:new Date(Date.now()+3600000)}});
  const send=vi.fn(async()=>{throw Error("ambiguous socket");});
  await drainAnnouncementEmails(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:a.id}}})).toMatchObject({status:"UNCERTAIN"});
  await prisma.announcementRecipient.updateMany({where:{announcementId:item.id,userId:b.id},data:{nextAttemptAt:new Date()}});
  await drainAnnouncementEmails(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:b.id}}})).toMatchObject({status:"QUEUED"});
  await reserveOrdinaryEmail(9);
  await expect(reserveOrdinaryEmail(1)).rejects.toThrow(/quota/);
  expect(await prisma.announcementEmailAttempt.count()).toBe(10);
  await prisma.user.update({where:{id:b.id},data:{notificationPrefs:'{"email":false}'}});
  await prisma.announcementRecipient.updateMany({where:{announcementId:item.id,userId:b.id},data:{nextAttemptAt:new Date()}});
  await prisma.announcementEmailAttempt.deleteMany(); // synthetic next quota window
  await drainAnnouncementEmails(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:b.id}}})).toMatchObject({status:"SKIPPED"});
 });

 it("refreshes only original skipped, unattempted recipients with newly recorded eligibility",async()=>{
  vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","false");
  const a=await user("refresh-a",{announcementVerifiedEmail:null});
  const b=await user("refresh-b",{announcementVerifiedEmail:null,notificationPrefs:'{"email":false}'});
  const c=await user("refresh-c",{announcementVerifiedEmail:null});
  const item=await createDraft({title:"Synthetic refresh",body:"Test only",kind:"ANNOUNCEMENT"},actor);
  await publish(item.id);
  await prisma.user.update({where:{id:a.id},data:{announcementVerifiedEmail:a.email}});
  await prisma.user.update({where:{id:b.id},data:{announcementVerifiedEmail:b.email}});
  await prisma.user.update({where:{id:c.id},data:{announcementVerifiedEmail:c.email}});
  await prisma.announcementRecipient.updateMany({where:{announcementId:item.id,userId:c.id},data:{attempts:1}});
  const late=await user("refresh-late");
  const results=await Promise.all([refreshSkippedRecipients(item.id,actor),refreshSkippedRecipients(item.id,actor)]);
  expect(results.sort()).toEqual([0,1]);
  expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:a.id}}})).toMatchObject({status:"QUEUED",attempts:0});
  for(const u of [b,c]) expect(await prisma.announcementRecipient.findUnique({where:{announcementId_userId:{announcementId:item.id,userId:u.id}}})).toMatchObject({status:"SKIPPED"});
  expect(await prisma.announcementRecipient.count({where:{announcementId:item.id,userId:late.id}})).toBe(0);
  expect(await drainAnnouncementEmails(vi.fn(async()=>{}))).toBe(0);
  await withdraw(item.id);
  expect(await refreshSkippedRecipients(item.id,actor)).toBeNull();
 });
 it("drains more than one batch, prioritizes ordinary jobs, stops on quota and honours retry timing",async()=>{
  vi.stubEnv("ANNOUNCEMENT_PROVIDER_DAILY_LIMIT","30");
  vi.stubEnv("ANNOUNCEMENT_ORDINARY_DAILY_RESERVE","22");
  for(let i=0;i<9;i++)await user("batch"+i);
  const item=await createDraft({title:"QA_TITLE_057",body:"Synthetic",kind:"ANNOUNCEMENT"},actor);
  await publish(item.id);
  expect(await nextAnnouncementWakeMs()).toBe(2000);
  const normal=vi.fn(async()=>{});
  registerHandler("synthetic_announcement_priority",normal);
  await enqueue("synthetic_announcement_priority",{});
  const send=vi.fn(async()=>{});
  const first=await drainOnce({workerId:"test",announcementSend:send});
  expect(first.processed).toBe(1);
  expect(first.announcementProcessed).toBe(0);
  expect(normal).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
  expect((await drainOnce({workerId:"test",announcementSend:send})).announcementProcessed).toBe(5);
  expect((await drainOnce({workerId:"test",announcementSend:send})).announcementProcessed).toBe(3);
  expect((await drainOnce({workerId:"test",announcementSend:send})).announcementProcessed).toBe(0);
  expect(send).toHaveBeenCalledTimes(8);
  expect(await nextAnnouncementWakeMs()).toBeNull();
  // Simulate a fresh quota window and explicit SMTP rejection for the final recipient.
  await prisma.announcementEmailAttempt.deleteMany();
  const reject=vi.fn(async()=>{throw {responseCode:450};});
  expect(await drainAnnouncementEmails(reject)).toBe(1);
  expect(await drainAnnouncementEmails(reject)).toBe(0);
  expect(reject).toHaveBeenCalledTimes(1);
  const wait=await nextAnnouncementWakeMs();
  expect(wait).not.toBeNull();
  expect(wait!).toBeGreaterThan(55_000);
  expect(wait!).toBeLessThan(65_000);
  expect(await nextAnnouncementWakeMs(1000)).toBeNull();
 });
 it("withdrawal hides content and cancels queued but preserves accepted and uncertain mail",async()=>{
  vi.stubEnv("ANNOUNCEMENT_PROVIDER_DAILY_LIMIT","30");
  vi.stubEnv("ANNOUNCEMENT_ORDINARY_DAILY_RESERVE","20");
  for(let i=0;i<7;i++)await user("withdraw"+i);
  const item=await createDraft({title:"QA_TITLE_090",body:"Synthetic",kind:"ANNOUNCEMENT"},actor);
  await publish(item.id);
  const send=vi.fn(async()=>{});
  expect(await drainAnnouncementEmails(send)).toBe(5);
  await Promise.all([withdraw(item.id),withdraw(item.id)]);
  expect((await publishedAnnouncements()).some(x=>x.id===item.id)).toBe(false);
  expect(await prisma.announcementRecipient.count({where:{announcementId:item.id,status:"SENT"}})).toBe(5);
  expect(await prisma.announcementRecipient.count({where:{announcementId:item.id,status:"SKIPPED"}})).toBe(2);
  await publish(item.id); // cannot accidentally republish a withdrawn item
  expect(await drainAnnouncementEmails(send)).toBe(0);
  expect(await nextAnnouncementWakeMs()).toBeNull();
  expect(send).toHaveBeenCalledTimes(5);
 });

 it("disabled dispatch stays inert; deletion anonymizes ledger; old quota attempts expire safely",async()=>{
  const a=await user("deleted"), b=await user("remaining");
  const item=await createDraft({title:"Delete test",body:"Synthetic",kind:"ANNOUNCEMENT"},actor);
  vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","false");
  await publish(item.id);
  const send=vi.fn(async()=>{});
  expect(await nextAnnouncementWakeMs()).toBeNull();
  expect(await drainAnnouncementEmails(send)).toBe(0);
  await prisma.user.delete({where:{id:a.id}});
  expect(await prisma.announcementRecipient.count({where:{announcementId:item.id,userId:null}})).toBe(1);
  vi.stubEnv("ANNOUNCEMENT_EMAIL_ENABLED","true");
  vi.stubEnv("ANNOUNCEMENT_PROVIDER_DAILY_LIMIT","30");
  vi.stubEnv("ANNOUNCEMENT_ORDINARY_DAILY_RESERVE","20");
  await prisma.announcementEmailAttempt.create({data:{createdAt:new Date(Date.now()-49*3600000)}});
  expect(await drainAnnouncementEmails(send)).toBe(2);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(b.email,"Delete test","Synthetic");
  expect(await prisma.announcementRecipient.findFirst({where:{announcementId:item.id,userId:null}})).toMatchObject({status:"SKIPPED"});
  expect(await prisma.announcementEmailAttempt.count({where:{createdAt:{lt:new Date(Date.now()-48*3600000)}}})).toBe(0);
 });
});
