import { redirect } from "next/navigation";
import { can,getAccessControl } from "@/lib/security/permissions";
import { adminAnnouncements,previewAudience } from "@/lib/platform/announcements";
import { saveDraft,publishDraft,withdrawPublished,queueNewlyEligible } from "./actions";
export const dynamic="force-dynamic";
export default async function AdminAnnouncementsPage({params,searchParams}:{params:{locale:string},searchParams:{error?:string,queued?:string}}){
 const {locale}=params;
 const fa=locale==="fa"; const tr=(en:string,dari:string)=>fa?dari:en;
 const access=await getAccessControl();
 if(!access) redirect(`/${locale}/login`);
 if(!can(access,"announcements.publish") || access.mustChangePassword) redirect(`/${locale}/dashboard`);
 const [items,audience]=await Promise.all([adminAnnouncements(),previewAudience()]);
 const draft=saveDraft.bind(null,locale), publish=publishDraft.bind(null,locale), withdraw=withdrawPublished.bind(null,locale), supplement=queueNewlyEligible.bind(null,locale);
 return <main className="mx-auto max-w-5xl p-6 space-y-6">
 <h1 className="text-2xl font-bold">{tr("Announcements and book club meetings","اعلان‌ها و جلسات کتاب‌خوانی")}</h1>
 {searchParams.error && <p role="alert">{tr("Check the required fields, HTTPS link, meeting time and confirmation.","فیلدها، لینک HTTPS، زمان جلسه و تأیید را بررسی کنید.")}</p>}
 {searchParams.queued!==undefined && <p role="status">{tr("Newly eligible recipients queued:","Newly eligible recipients queued:")} {searchParams.queued}</p>}
 <p>{tr("Create a draft, review it, then publish. The website updates immediately; email delivery is queued for eligible subscribers.","پیش‌نویس بسازید، بررسی و سپس نشر کنید. اعلان فوراً در وب‌سایت ظاهر می‌شود؛ ایمیل واجدان شرایط در صف قرار می‌گیرد.")}</p>
 <form action={draft} className="grid gap-3 rounded border p-4">
 <label>{tr("Title","عنوان")}<input className="block w-full border rounded p-2" name="title" required minLength={3} maxLength={200}/></label>
 <label>{tr("Message","پیام")}<textarea className="block w-full border rounded p-2" name="body" required minLength={3} maxLength={4000}/></label>
 <label>{tr("Type","نوع")}<select className="block border rounded p-2" name="kind"><option value="ANNOUNCEMENT">{tr("Announcement","اعلان")}</option><option value="MEETING">{tr("Book club meeting","جلسه کتاب‌خوانی")}</option></select></label>
 <label>{tr("HTTPS link (Google Meet for meetings)","لینک HTTPS (Google Meet برای جلسات)")}<input className="block w-full border rounded p-2" name="link" type="url" maxLength={2048}/></label>
 <label>{tr("Meeting local time (leave blank for announcements)","زمان محلی جلسه؛ برای اعلان خالی بگذارید")}<input className="block w-full border rounded p-2" name="meetingAt" type="datetime-local" step="60"/><span className="block">{tr("Time zone offset","اختلاف منطقه زمانی")}</span><input className="block border rounded p-2" name="timezoneOffset" defaultValue="+04:30" pattern="[+-][0-9]{2}:[0-9]{2}" aria-label={tr("Time zone offset","اختلاف منطقه زمانی")}/></label>
 <button className="rounded bg-blue-700 text-white p-2" type="submit">{tr("Save draft","ذخیره پیش‌نویس")}</button>
 </form>
 <p>{tr("Estimated email-eligible users","کاربران واجد شرایط ایمیل")}: {audience.eligible}; {tr("Not eligible","فاقد شرایط")}: {audience.skipped}. {tr("Unverified addresses (included in skipped)","نشانی‌های تأییدنشده (در شمار رد شده)")} : {audience.unverified}. {tr("Only verified addresses with email explicitly enabled receive bulk mail; others can view notices in the website.","فقط نشانی‌های تأییدشده با ایمیل فعال پیام دریافت می‌کنند؛ دیگران اعلان را در وب‌سایت می‌بینند.")} {!audience.emailEnabled && tr("Email sending is paused pending sender configuration.","ارسال ایمیل تا تنظیم فرستنده متوقف است.")}</p>
 {items.map(a=>{const counts=Object.fromEntries(["QUEUED","SENDING","SENT","SKIPPED","FAILED","UNCERTAIN"].map(s=>[s,a.recipients.filter(r=>r.status===s).length]));return <article key={a.id} className="rounded border p-4 space-y-2">
  <h2 className="font-bold">{a.title}</h2><p className="whitespace-pre-wrap">{a.body}</p>
  {a.meetingAt && <p>{a.meetingAt.toISOString()}</p>}
  {a.link && <a className="underline break-all" href={a.link} rel="noopener noreferrer" target="_blank">{a.link}</a>}
  {a.publishedAt ? <><p>{tr("Published","نشر شده")}: {a.publishedAt.toISOString()}</p>{a.withdrawnAt ? <p>{tr("Withdrawn","لغو شده")}: {a.withdrawnAt.toISOString()}</p> : <form action={withdraw} className="space-y-2"><input type="hidden" name="id" value={a.id}/><label className="block"><input type="checkbox" name="confirm" value="yes" required/> {tr("Hide this announcement and cancel queued mail. Emails already sent or in flight cannot be recalled.","این اعلان پنهان و ایمیل‌های در صف لغو شوند. ایمیل‌های ارسال‌شده یا در حال ارسال قابل بازگرداندن نیستند.")}</label><button type="submit" className="rounded border p-2">{tr("Withdraw","لغو نشر")}</button></form>}<p>{tr("Queued","در صف")}: {counts.QUEUED} · {tr("Sending","در حال ارسال")}: {counts.SENDING} · {tr("Sent","ارسال شد")}: {counts.SENT} · {tr("Skipped","رد شده")}: {counts.SKIPPED} · {tr("Failed","ناموفق")}: {counts.FAILED} · {tr("Uncertain / review","نامشخص / بررسی")}: {counts.UNCERTAIN}</p>{!a.withdrawnAt && audience.emailEnabled && counts.SKIPPED>0 && <form action={supplement} className="space-y-2 border-t pt-2" dir="ltr">
    <input type="hidden" name="id" value={a.id}/><p>Queue only previously skipped, never-attempted members who have since verified and subscribed. No duplicate website post.</p>
    {a.emailDeliveryDeadline && <p>Existing cutoff: {a.emailDeliveryDeadline.toISOString()}</p>}
    <label>Delivery cutoff (local time)<input name="deadline" required type="datetime-local" defaultValue={a.emailDeliveryDeadline?.toISOString().slice(0,16)}/></label>
    <label>Timezone offset<input name="timezoneOffset" required pattern="[+-][0-9]{2}:[0-9]{2}" defaultValue="+00:00"/></label>
    <label><input type="checkbox" name="confirmSupplement" value="yes" required/> Confirm email delivery only to newly eligible members.</label>
    <button type="submit" className="rounded border p-2">Queue newly eligible recipients</button>
  </form>}</> : <form action={publish} className="space-y-2">
   <input type="hidden" name="id" value={a.id}/><label className="block"><input type="checkbox" name="confirm" value="yes" required/> {tr("I have reviewed this draft and confirm publication and eligible email invitations.","پیش‌نویس را بررسی کرده و نشر و دعوت ایمیلی واجدان شرایط را تأیید می‌کنم.")}</label>
   <button className="rounded bg-blue-700 text-white p-2" type="submit">{tr("Publish","نشر")}</button></form>}
 </article>})}
 </main>
}
