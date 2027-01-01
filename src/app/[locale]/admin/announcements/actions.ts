"use server";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/security/permissions";
import { recordAudit } from "@/lib/security/audit";
import { announcementInput } from "@/lib/platform/announcements-policy";
import { createDraft, publish, withdraw, queueSupplement } from "@/lib/platform/announcements";
function location(locale:string){return `/${locale==="fa"?"fa":"en"}/admin/announcements`;}
export async function saveDraft(locale:string, data:FormData){
  const access=await requirePermission("announcements.publish");
  const localTime=data.get("meetingAt");
  const offset=data.get("timezoneOffset");
  const meetingAt=typeof localTime==="string" && localTime ? localTime + ":00" + String(offset??"") : undefined;
  const parsed=announcementInput.safeParse({title:data.get("title"),body:data.get("body"),kind:data.get("kind"),link:data.get("link")||undefined,meetingAt});
  if(!parsed.success) redirect(location(locale)+"?error=invalid");
  const item=await createDraft(parsed.data,access.userId);
  await recordAudit({actorId:access.userId,actorEmail:access.email,action:"announcement.draft",targetType:"PublishedAnnouncement",targetId:item.id});
  redirect(location(locale));
}
export async function publishDraft(locale:string,data:FormData){
  const access=await requirePermission("announcements.publish");
  const id=String(data.get("id")??"");
  if(!id || data.get("confirm")!=="yes") redirect(location(locale)+"?error=confirm");
  let item;
  try { item=await publish(id); } catch { redirect(location(locale)+"?error=invalid"); }
  if(!item) redirect(location(locale)+"?error=invalid");
  await recordAudit({actorId:access.userId,actorEmail:access.email,action:"announcement.publish",targetType:"PublishedAnnouncement",targetId:item.id});
  redirect(location(locale));
}

export async function withdrawPublished(locale:string,data:FormData){
  const access=await requirePermission("announcements.publish");
  const id=String(data.get("id")??"");
  if(!id || data.get("confirm")!=="yes") redirect(location(locale)+"?error=confirm");
  const item=await withdraw(id);
  if(!item?.withdrawnAt) redirect(location(locale)+"?error=invalid");
  await recordAudit({actorId:access.userId,actorEmail:access.email,action:"announcement.withdraw",targetType:"PublishedAnnouncement",targetId:item.id});
  redirect(location(locale));
}

export async function queueNewlyEligible(locale:string,data:FormData) {
  const access=await requirePermission("announcements.publish");
  const id=String(data.get("id")??"");
  const local=String(data.get("deadline")??"");
  const zone=String(data.get("timezoneOffset")??"");
  if(!id || data.get("confirmSupplement")!=="yes" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !/^[+-]\d{2}:\d{2}$/.test(zone)) redirect(location(locale)+"?error=confirm");
  let count:number;
  try {count=await queueSupplement(id,new Date(local+":00"+zone));} catch {redirect(location(locale)+"?error=invalid");}
  await recordAudit({actorId:access.userId,actorEmail:access.email,action:"announcement.supplement",targetType:"PublishedAnnouncement",targetId:id});
  redirect(location(locale)+`?queued=${count}`);
}
