"use server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/security/session";
import { setAnnouncementSubscription } from "@/lib/platform/announcements";
export async function changeAnnouncementSubscription(locale:string,data:FormData) {
  const route=`/${locale==="fa"?"fa":"en"}/announcements`;
  const user=await getSessionUser();
  if(!user) redirect(`/${locale==="fa"?"fa":"en"}/login`);
  const choice=data.get("subscribe");
  if(choice!=="yes" && choice!=="no") redirect(route+"?subscription=invalid");
  const ok=await setAnnouncementSubscription(user.id,choice==="yes");
  redirect(route+`?subscription=${ok?"saved":"unavailable"}`);
}
