import { readTeamPhoto } from "@/lib/platform/team-roster";
import { teamId,teamVersion } from "@/lib/platform/team-fields";

export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:{id:string}}) {
  if (!teamId.safeParse(params.id).success) return new Response(null,{status:404});
  const v=teamVersion.safeParse(new URL(request.url).searchParams.get("v"));
  if(!v.success)return new Response(null,{status:404});
  const row=await readTeamPhoto(params.id,v.data);
  if(!row?.photo)return new Response(null,{status:404});
  return new Response(new Uint8Array(row.photo),{headers:{
    "Content-Type":row.contentType,"Content-Length":String(row.photo.byteLength),
    "Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; sandbox",
  }});
}
