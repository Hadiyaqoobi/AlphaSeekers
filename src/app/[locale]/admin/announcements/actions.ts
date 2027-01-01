"use server";
import { redirect } from "next/navigation";
import { requirePermission, requireSuperAdmin } from "@/lib/security/permissions";
import { recordAudit } from "@/lib/security/audit";
import { announcementInput } from "@/lib/platform/announcements-policy";
import { createDraft, publish, withdraw, refreshSkippedRecipients } from "@/lib/platform/announcements";
import { addressVerificationInput, confirmAddress } from "@/lib/platform/admin-address-verification";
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

export async function verifyRecipientAddress(locale:string,data:FormData){
  const access=await requireSuperAdmin();
  const parsed=addressVerificationInput.safeParse({email:data.get("email"),reference:data.get("reference"),confirmed:data.get("confirm")});
  if(!parsed.success) redirect(location(locale)+"?error=invalid-verification");
  if(!await confirmAddress(access.userId,parsed.data)) redirect(location(locale)+"?error=invalid-verification");
  redirect(location(locale)+"?verified=1");
}

export async function refreshRecipients(locale:string,data:FormData){
  const access=await requirePermission("announcements.publish");
  const id=String(data.get("id")??"");
  if(!id || data.get("confirm")!=="yes") redirect(location(locale)+"?error=confirm");
  const count=await refreshSkippedRecipients(id,access.userId);
  if(count===null) redirect(location(locale)+"?error=invalid");
  redirect(location(locale)+"?refreshed="+count);
}
