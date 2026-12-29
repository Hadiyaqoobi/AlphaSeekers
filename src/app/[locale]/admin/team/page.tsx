import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccessControl } from "@/lib/security/permissions";
import { canManageTeam } from "@/lib/platform/team-access";
import { listTeamRoster, MAX_TEAM_MEMBERS } from "@/lib/platform/team-roster";
import { TeamMemberForm } from "@/components/team/team-member-form";

export const dynamic="force-dynamic";
export default async function AdminTeamPage({params,searchParams}:{params:{locale:string};searchParams:{result?:string}}) {
  const locale=params.locale==="fa"?"fa":"en",fa=locale==="fa",t=(en:string,dari:string)=>fa?dari:en;
  if(!canManageTeam(await getAccessControl()))redirect(`/${locale}/dashboard`);
  const members=await listTeamRoster();
  const messages:Record<string,string>={
    saved:t("Profile saved and published.","اطلاعات ذخیره و منتشر شد."),
    removed:t("Profile removed from the Team page.","عضو از صفحه تیم حذف شد."),
    conflict:t("This profile has changed. Reload the page and try again.","اطلاعات تغییر کرده است. صفحه را دوباره باز کنید."),
    limit:t("The team has reached its maximum size.","تعداد اعضای تیم به حد مجاز رسیده است."),
    invalid:t("Check all fields, lengths and private contact details.","تمام فیلدها، طول متن و اطلاعات تماس خصوصی را بررسی کنید."),
    consent:t("Please confirm permission to publish.","رضایت برای انتشار را تأیید کنید."),
    photo:t("The photo is invalid or too large.","عکس نامعتبر یا بیش از حد بزرگ است."),
    forbidden:t("Team management access was removed. Contact a super administrator.","دسترسی مدیریت تیم حذف شد. با مدیر ارشد تماس بگیرید."),
    unavailable:t("Unable to save changes. Please try again shortly.","ذخیره تغییرات ممکن نشد. کمی بعد دوباره تلاش کنید."),
  };
  const result=searchParams.result;
  return <section className="space-y-5">
    <header className="hero-panel p-5 space-y-2"><h1 className="text-3xl font-black">{t("Manage team","مدیریت تیم")}</h1>
      <p>{t("Add, edit or remove public bilingual profiles. Changes appear on the Team page immediately.","اطلاعات عمومی دوزبانه اعضا را اضافه، ویرایش یا حذف کنید. تغییرات فوراً در صفحه تیم ظاهر می‌شود.")}</p>
      <Link href={`/${locale}/team`} className="underline text-sm">{t("View public Team page","مشاهده صفحه عمومی تیم")}</Link>
    </header>
    {result&&messages[result]?<p className="panel p-4" role="status">{messages[result]}</p>:null}
    {members.length<MAX_TEAM_MEMBERS?<TeamMemberForm key="new" id={randomUUID()} locale={locale} order={Math.min(1000,Math.max(0,...members.map(m=>m.order))+1)}/>:null}
    {members.map(m=><TeamMemberForm key={m.id+":"+m.version} id={m.id} member={m} locale={locale} order={m.order}/>)}
  </section>;
}
