import { guardAppreciationAdmin, appreciationJson, PRIVATE_APPRECIATION_HEADERS } from "@/lib/certificates/appreciation-admin";
import { loadReaderArtwork } from "@/lib/certificates/reader-artwork";
export const dynamic="force-dynamic";
export async function GET(request: Request) {
  const guard=await guardAppreciationAdmin(); if(!guard.ok)return guard.response;
  const version=new URL(request.url).searchParams.get("version");
  if(version!=="1" && version!=="2")return appreciationJson({message:"Unsupported artwork"},404);
  const art=await loadReaderArtwork(Number(version));
  if(!art)return appreciationJson({message:"Book Reader artwork unavailable"},503);
  return new Response(new Uint8Array(art),{headers:{...PRIVATE_APPRECIATION_HEADERS,"Content-Type":"image/png","X-Content-Type-Options":"nosniff"}});
}
