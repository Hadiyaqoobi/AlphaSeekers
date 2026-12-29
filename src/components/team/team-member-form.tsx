"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import type { ManagedTeamMember } from "@/lib/platform/team-roster";
import { saveTeamAction, removeTeamAction } from "@/app/[locale]/admin/team/actions";

const limit=512*1024;
async function convertPhoto(file:File):Promise<File> {
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024)throw Error("Invalid file");
  const bitmap=await createImageBitmap(file);
  try {
    if(bitmap.width*bitmap.height>32_000_000)throw Error("Image too large");
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d");
    if(!ctx)throw Error("Canvas unavailable");
    let scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
    for(let i=0;i<8;i++){
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,"image/png"));
      if(blob&&blob.size<=limit)return new File([blob],"team-photo.png",{type:"image/png"});
      scale*=0.75;
    }
    throw Error("Image too large");
  } finally {bitmap.close();}
}
function Submit({label}:{label:string}){const {pending}=useFormStatus();return <button className="btn-primary" disabled={pending} type="submit">{label}</button>;}
export function TeamMemberForm({member,id,locale,order}:{member?:ManagedTeamMember;id:string;locale:string;order:number}) {
  const fa=locale==="fa", t=(en:string,dari:string)=>fa?dari:en;
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const fields=[
    ["name","Name (English)","نام (انگلیسی)",120],["nameDari","Name (Dari)","نام (دری)",120],
    ["role","Role (English)","سمت (انگلیسی)",160],["roleDari","Role (Dari)","سمت (دری)",160],
    ["bio","Biography (English)","زندگی‌نامه (انگلیسی)",3000],["bioDari","Biography (Dari)","زندگی‌نامه (دری)",3000],
  ] as const;
  async function submit(form:FormData) {
    setError("");setBusy(true);
    try {
      const file=form.get("photo");
      if(file instanceof File&&file.size>0){
        if(form.get("removePhoto")==="yes")throw Error("Conflicting photo actions");
        form.set("photo",await convertPhoto(file));
      }
    } catch {
      setError(t("Choose a valid JPEG, PNG or WebP photo (up to 8 MB), or remove the existing photo separately.","تصویر معتبر JPEG، PNG یا WebP (تا ۸ مگابایت) انتخاب کنید یا عکس موجود را جداگانه حذف نمایید."));
      setBusy(false);return;
    }
    try {await saveTeamAction(locale,form);} finally {setBusy(false);}
  }
  return <section className="panel p-5 space-y-4">
    <h2 className="text-xl font-bold">{member?t("Edit team member","ویرایش عضو تیم"):t("Add team member","افزودن عضو تیم")}</h2>
    {member?.photo?<img src={member.photo} alt={fa?member.nameDari:member.name} className="w-28 h-32 rounded-lg object-cover"/>:null}
    <form action={submit} className="space-y-4">
      <input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={member?.version??0}/><input type="hidden" name="intent" value={member?"edit":"create"}/>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key,en,dari,max])=><label key={key} className="grid gap-1 text-sm font-medium">{t(en,dari)}
          {key.startsWith("bio")?<textarea className="field-input" dir="auto" name={key} required rows={4} maxLength={max} defaultValue={member?.[key]??""}/>:<input className="field-input" dir="auto" name={key} required maxLength={max} defaultValue={member?.[key]??""}/>}
        </label>)}
        <label className="grid gap-1 text-sm">{t("Display order","ترتیب نمایش")}<input name="order" className="field-input" type="number" min={1} max={1000} required defaultValue={order}/></label>
        <label className="grid gap-1 text-sm">{t("Photo (optional; JPEG, PNG, WebP)","عکس (اختیاری؛ JPEG، PNG، WebP)")}<input name="photo" type="file" accept="image/jpeg,image/png,image/webp"/></label>
        {member?.photo?<label className="flex gap-2 text-sm"><input name="removePhoto" value="yes" type="checkbox"/>{t("Remove existing photo","حذف عکس موجود")}</label>:null}
        <p className="sm:col-span-2 text-sm text-ink-soft">{t("Only public profile information. Do not enter email, phone or private details. Photos are resized and re-encoded.","فقط اطلاعات عمومی. ایمیل، شماره تماس یا اطلاعات خصوصی وارد نکنید. اندازه و قالب عکس تنظیم می‌شود.")}</p>
        <label className="sm:col-span-2 flex gap-2 text-sm"><input name="confirmPublic" value="yes" type="checkbox" required/>{t("I confirm the person has agreed to publish these details and photo.","تأیید می‌کنم که شخص برای انتشار این اطلاعات و عکس رضایت دارد.")}</label>
        {error?<p role="alert" className="sm:col-span-2 text-red-400">{error}</p>:null}
        <div className="sm:col-span-2"><Submit label={t("Save and publish","ذخیره و انتشار")}/></div>
      </fieldset>
    </form>
    {member?<form action={removeTeamAction.bind(null,locale)} className="border-t border-white/10 pt-4 space-y-3">
      <input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={member.version}/>
      <label className="flex gap-2 text-sm"><input name="confirmRemove" value="yes" type="checkbox" required/>{t("Confirm removal from the public Team page (does not remove a login account).","حذف از صفحه عمومی تیم را تأیید می‌کنم (حساب ورود حذف نمی‌شود).")}</label>
      <Submit label={t("Remove team member","حذف عضو تیم")}/>
    </form>:null}
  </section>;
}
