"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAccessControl } from "@/lib/security/permissions";
import { canManageTeam } from "@/lib/platform/team-access";
import { teamFields, teamId, teamVersion } from "@/lib/platform/team-fields";
import { MAX_BOOK_PHOTO_BYTES } from "@/lib/platform/library-book-fields";
import { sanitiseBookPhoto } from "@/lib/platform/library-book-photo";
import { removeTeamMember, saveTeamMember, type TeamPhotoUpdate,type TeamMutationResult } from "@/lib/platform/team-roster";

const route=(locale:string)=>`/${locale==="fa"?"fa":"en"}/admin/team`;
function finish(locale:string,result:string,changed=false):never {
  if(changed){revalidatePath("/en/team");revalidatePath("/fa/team");revalidatePath(route(locale));}
  redirect(route(locale)+"?result="+result);
}
async function guard(locale:string) {
  const access=await getAccessControl();
  if(!canManageTeam(access)||!access) redirect(`/${locale==="fa"?"fa":"en"}/dashboard`);
  return access;
}
export async function saveTeamAction(locale:string,form:FormData) {
  const access=await guard(locale);
  const id=teamId.safeParse(form.get("id")), version=teamVersion.safeParse(form.get("version"));
  const intent=form.get("intent");
  const fields=teamFields.safeParse(Object.fromEntries(["name","nameDari","role","roleDari","bio","bioDari","order"].map(k=>[k,form.get(k)])));
  if(!id.success||!version.success||!fields.success||(intent!=="create"&&intent!=="edit"))finish(locale,"invalid");
  if(form.get("confirmPublic")!=="yes")finish(locale,"consent");
  const file=form.get("photo"),remove=form.get("removePhoto")==="yes";
  let photo:TeamPhotoUpdate=remove?{kind:"remove"}:{kind:"keep"};
  if(file&&typeof file!=="string"&&file.size>0) {
    if(remove||file.size>MAX_BOOK_PHOTO_BYTES)finish(locale,"photo");
    const clean=sanitiseBookPhoto(new Uint8Array(await file.arrayBuffer()),file.type);
    if(!clean)finish(locale,"photo");
    photo={kind:"replace",bytes:clean};
  } else if(typeof file==="string"&&file)finish(locale,"photo");
  let result:TeamMutationResult;
  try {result=await saveTeamMember({id:id.data,version:version.data,create:intent==="create",fields:fields.data,photo,actorId:access.userId});} catch {finish(locale,"unavailable");}
  finish(locale,result,result==="saved");
}
export async function removeTeamAction(locale:string,form:FormData) {
  const access=await guard(locale);
  const id=teamId.safeParse(form.get("id")),version=teamVersion.safeParse(form.get("version"));
  if(!id.success||!version.success||form.get("confirmRemove")!=="yes")finish(locale,"invalid");
  let result:TeamMutationResult;
  try {result=await removeTeamMember(id.data,version.data,access.userId);} catch {finish(locale,"unavailable");}
  finish(locale,result,result==="removed");
}
