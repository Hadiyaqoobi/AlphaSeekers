import { guardAppreciationAdmin, appreciationJson } from "@/lib/certificates/appreciation-admin";
import { getReaderPrintForStaff } from "@/lib/platform/reader-certificates";
import { loadReaderArtwork } from "@/lib/certificates/reader-artwork";
export const dynamic="force-dynamic";
export async function GET(_request:Request,{params}:{params:{code:string}}){
  const guard=await guardAppreciationAdmin();if(!guard.ok)return guard.response;
  const content=await getReaderPrintForStaff(params.code);
  if(!content)return appreciationJson({message:"No printable award"},404);
  if(!(await loadReaderArtwork(content.layoutVersion)))return appreciationJson({message:"Book Reader artwork unavailable"},503);
  return appreciationJson({content});
}
