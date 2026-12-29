import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/security/session";
import { prisma } from "@/lib/prisma";
import { publishedAnnouncements } from "@/lib/platform/announcements";
export const dynamic="force-dynamic";
export default async function AnnouncementsPage({params}:{params:{locale:string}}){
 const locale=params.locale; const fa=locale==="fa";
 const user=await getSessionUser();
 if(!user) redirect(`/${locale}/login`);
 const current=await prisma.user.findUnique({where:{id:user.id},select:{deactivatedAt:true,mustChangePassword:true,approvedAt:true,role:true}});
 if(!current || current.deactivatedAt || current.mustChangePassword || (!current.approvedAt && current.role!=="ADMIN")) redirect(`/${locale}/dashboard`);
 const items=await publishedAnnouncements();
 return <main className="max-w-4xl mx-auto p-6 space-y-4"><h1 className="text-2xl font-bold">{fa?"اعلان‌ها و جلسات":"Announcements and meetings"}</h1>
 {!items.length && <p>{fa?"فعلاً اعلانی موجود نیست.":"No announcements yet."}</p>}
 {items.map(a=><article key={a.id} className="rounded border p-4 space-y-2"><h2 className="font-bold">{a.title}</h2><p className="whitespace-pre-wrap">{a.body}</p>{a.meetingAt&&<p>{a.meetingAt.toISOString()}</p>}{a.link&&<a className="underline break-all" href={a.link} target="_blank" rel="noopener noreferrer">{fa?"باز کردن لینک":"Open link"}</a>}</article>)}
 </main>
}
