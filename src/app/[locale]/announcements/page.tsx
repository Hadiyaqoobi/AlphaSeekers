import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/security/session";
import { prisma } from "@/lib/prisma";
import { changeAnnouncementSubscription } from "./actions";
import { eligible } from "@/lib/platform/announcements-policy";
import { publishedAnnouncements } from "@/lib/platform/announcements";
export const dynamic="force-dynamic";
export default async function AnnouncementsPage({params,searchParams}:{params:{locale:string},searchParams?:{subscription?:string}}){
 const locale=params.locale; const fa=locale==="fa";
 const user=await getSessionUser();
 if(!user) redirect(`/${locale}/login`);
 const current=await prisma.user.findUnique({where:{id:user.id},select:{email:true,announcementVerifiedEmail:true,announcementSubscribedEmail:true,notificationPrefs:true,deactivatedAt:true,mustChangePassword:true,approvedAt:true,role:true}});
 if(!current || current.deactivatedAt || current.mustChangePassword || (!current.approvedAt && current.role!=="ADMIN")) redirect(`/${locale}/dashboard`);
 const items=await publishedAnnouncements();
 const verified=current.announcementVerifiedEmail===current.email;
 const subscribed=current.announcementSubscribedEmail===current.email;
 const maySubscribe=eligible({...current,announcementSubscribedEmail:current.email});
 const subscriptionAction=changeAnnouncementSubscription.bind(null,locale);
 return <main className="max-w-4xl mx-auto p-6 space-y-4"><h1 className="text-2xl font-bold">{fa?"اعلان‌ها و جلسات":"Announcements and meetings"}</h1>
 <section className="rounded border p-4 space-y-2" dir="ltr">
 <h2 className="font-semibold">Announcement email subscriptions</h2>
 <p>Email notices are optional. Subscribe with your verified email address and unsubscribe any time.</p>
 {searchParams?.subscription==="saved"&&<p role="status">Your preference was saved.</p>}
 {searchParams?.subscription==="unavailable"&&<p role="alert">Verify your email and check your email notification preference first.</p>}
 {!verified&&<p>Sign out and <a className="underline" href={`/${locale}/login`}>sign in using Google with the same email</a> to verify your address. The website notices are always available to approved members.</p>}
 {verified&&!maySubscribe&&!subscribed&&<p>Enable email notifications in your <a className="underline" href={`/${locale}/profile`}>profile</a> before subscribing.</p>}
 {subscribed ? <form action={subscriptionAction}><button name="subscribe" value="no" type="submit" className="rounded border p-2">Unsubscribe from announcement emails</button></form> : maySubscribe&&<form action={subscriptionAction}><button name="subscribe" value="yes" type="submit" className="rounded border p-2">Subscribe to announcement emails</button></form>}
 </section>
 {!items.length && <p>{fa?"فعلاً اعلانی موجود نیست.":"No announcements yet."}</p>}
 {items.map(a=><article key={a.id} className="rounded border p-4 space-y-2"><h2 className="font-bold">{a.title}</h2><p className="whitespace-pre-wrap">{a.body}</p>{a.meetingAt&&<p>{a.meetingAt.toISOString()}</p>}{a.link&&<a className="underline break-all" href={a.link} target="_blank" rel="noopener noreferrer">{fa?"باز کردن لینک":"Open link"}</a>}</article>)}
 </main>
}
