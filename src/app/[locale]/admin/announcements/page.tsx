import { redirect } from "next/navigation";
import { can,getAccessControl } from "@/lib/security/permissions";
import { adminAnnouncements,previewAudience } from "@/lib/platform/announcements";
import { saveDraft,publishDraft,withdrawPublished,verifyRecipientAddress,refreshRecipients } from "./actions";
export const dynamic="force-dynamic";
export default async function AdminAnnouncementsPage({params,searchParams}:{params:{locale:string},searchParams:{error?:string;verified?:string;refreshed?:string}}){
 const {locale}=params;
 const fa=locale==="fa"; const tr=(en:string,dari:string)=>fa?dari:en;
 const access=await getAccessControl();
 if(!access) redirect(`/${locale}/login`);
 if(!can(access,"announcements.publish") || access.mustChangePassword) redirect(`/${locale}/dashboard`);
 const [items,audience]=await Promise.all([adminAnnouncements(),previewAudience()]);
 const draft=saveDraft.bind(null,locale), publish=publishDraft.bind(null,locale), withdraw=withdrawPublished.bind(null,locale);
 return <main className="mx-auto max-w-5xl p-6 space-y-6">
 <h1 className="text-2xl font-bold">{tr("Announcements and book club meetings","اعلان‌ها و جلسات کتاب‌خوانی")}</h1>
 {searchParams.error && <p role="alert">{tr("Check the required fields, HTTPS link, meeting time and confirmation.","فیلدها، لینک HTTPS، زمان جلسه و تأیید را بررسی کنید.")}</p>}
 {searchParams.refreshed && /^\d+$/.test(searchParams.refreshed) && <p role="status">{tr("Newly eligible recipients queued","گیرندگان تازه واجد شرایط در صف قرار گرفتند")}: {searchParams.refreshed}</p>}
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
 {access.isSuper && <form action={verifyRecipientAddress.bind(null,locale)} className="grid gap-3 rounded border p-4" dir="ltr">
 <h2 className="font-bold">Administrator-confirmed email address</h2>
 <p>Record an individual address that you have independently verified for its owner. This does not change their email subscription or send the announcement.</p>
 {searchParams.verified === "1" && <p role="status">Address confirmation saved.</p>}
 <label>Exact account email<input name="email" type="email" required maxLength={254} className="block w-full border rounded p-2"/></label>
 <label>Individual verification record reference (no personal details)<input name="reference" required minLength={8} maxLength={160} className="block w-full border rounded p-2"/></label>
 <label><input name="confirm" type="checkbox" value="yes" required/> I have independently verified that this exact address belongs to the account owner.</label>
 <button className="rounded border p-2" type="submit">Record address verification</button>
 </form>}
 {items.map(a=>{const counts=Object.fromEntries(["QUEUED","SENDING","SENT","SKIPPED","FAILED","UNCERTAIN"].map(s=>[s,a.recipients.filter(r=>r.status===s).length]));return <article key={a.id} className="rounded border p-4 space-y-2">
  <h2 className="font-bold">{a.title}</h2><p className="whitespace-pre-wrap">{a.body}</p>
  {a.meetingAt && <p>{a.meetingAt.toISOString()}</p>}
  {a.link && <a className="underline break-all" href={a.link} rel="noopener noreferrer" target="_blank">{a.link}</a>}
  {a.publishedAt ? <><p>{tr("Published","نشر شده")}: {a.publishedAt.toISOString()}</p>{a.withdrawnAt ? <p>{tr("Withdrawn","لغو شده")}: {a.withdrawnAt.toISOString()}</p> : <form action={withdraw} className="space-y-2"><input type="hidden" name="id" value={a.id}/><label className="block"><input type="checkbox" name="confirm" value="yes" required/> {tr("Hide this announcement and cancel queued mail. Emails already sent or in flight cannot be recalled.","این اعلان پنهان و ایمیل‌های در صف لغو شوند. ایمیل‌های ارسال‌شده یا در حال ارسال قابل بازگرداندن نیستند.")}</label><button type="submit" className="rounded border p-2">{tr("Withdraw","لغو نشر")}</button></form>}<p>{tr("Queued","در صف")}: {counts.QUEUED} · {tr("Sending","در حال ارسال")}: {counts.SENDING} · {tr("Sent","ارسال شد")}: {counts.SENT} · {tr("Skipped","رد شده")}: {counts.SKIPPED} · {tr("Failed","ناموفق")}: {counts.FAILED} · {tr("Uncertain / review","نامشخص / بررسی")}: {counts.UNCERTAIN}</p>{!a.withdrawnAt && (!a.meetingAt || a.meetingAt>new Date()) && counts.SKIPPED>0 && <form action={refreshRecipients.bind(null,locale)} className="space-y-2">
   <input type="hidden" name="id" value={a.id}/>
   <label className="block"><input type="checkbox" name="confirm" value="yes" required/> {tr("Queue previously skipped recipients only if they are now eligible; never resend attempted emails.","گیرندگان قبلاً ردشده تنها در صورت واجد شرایط شدن در صف قرار گیرند؛ ایمیل‌های قبلاً تلاش‌شده دوباره ارسال نشوند.")}</label>
   <button className="rounded border p-2" type="submit">{tr("Refresh eligible recipients","بازبینی گیرندگان واجد شرایط")}</button>
  </form>}</> : <form action={publish} className="space-y-2">
   <input type="hidden" name="id" value={a.id}/><label className="block"><input type="checkbox" name="confirm" value="yes" required/> {tr("I have reviewed this draft and confirm publication and eligible email invitations.","پیش‌نویس را بررسی کرده و نشر و دعوت ایمیلی واجدان شرایط را تأیید می‌کنم.")}</label>
   <button className="rounded bg-blue-700 text-white p-2" type="submit">{tr("Publish","نشر")}</button></form>}
 </article>})}
 </main>
}
