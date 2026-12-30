import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const state=vi.hoisted(()=>({guard:vi.fn(),issue:vi.fn(),send:vi.fn(),artwork:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/certificates/appreciation-admin",async original=>({...await original<typeof import("@/lib/certificates/appreciation-admin")>(),guardAppreciationAdmin:state.guard}));
vi.mock("@/lib/certificates/appreciation-artwork",()=>({loadAppreciationArtwork:state.artwork}));
vi.mock("@/lib/certificates/reader-artwork",()=>({readerArtworkReady:state.artwork}));
vi.mock("@/lib/platform/appreciation-certificates",()=>({issueAppreciation:state.issue}));
vi.mock("@/lib/platform/reader-certificates",()=>({issueReader:state.issue}));
vi.mock("@/lib/platform/standalone-certificate-email",()=>({emailStandaloneCertificate:state.send}));
vi.mock("@/lib/security/audit",()=>({recordAudit:state.audit}));
import {NextRequest} from "next/server";
import {POST as appPOST} from "@/app/api/admin/certificates/appreciation/route";
import {POST as readerPOST} from "@/app/api/admin/certificates/reader/route";
const fixtures={appreciation:{recipientFirstName:"synthetic",recipientLastName:"recipient",awardDate:"2026-12-29",reason:"Test award"},
 reader:{recipientFirstName:"synthetic",recipientLastName:"recipient",awardDate:"2026-12-29",readingMonth:"2026-12",bookTitle:"Test book",authorName:"Test author"}};
const id="c6d7c603-2fe0-4617-96ba-d145c59daee1";
const req=(kind:string,draft:object,confirmed=true)=>new NextRequest("http://localhost/api/admin/certificates/"+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmed,submissionId:id,draft})});
describe("standalone certificate issuance entry points",()=>{
 beforeEach(()=>{
  vi.resetAllMocks();
  state.guard.mockResolvedValue({ok:true,access:{userId:"synthetic-staff",email:"staff@example.invalid"}});
  state.artwork.mockResolvedValue(true);state.issue.mockResolvedValue({kind:"issued",code:"synthetic-code"});state.send.mockResolvedValue("SENT");
 });
 for(const kind of ["appreciation","reader"] as const){
  const post=kind==="appreciation"?appPOST:readerPOST;
  it(kind+" blank email issues without send; filled issue sends once; replay does not resend",async()=>{
    let response=await post(req(kind,{...fixtures[kind],recipientEmail:""}));
    expect(response.status).toBe(201);expect(state.send).not.toHaveBeenCalled();
    expect(state.issue.mock.calls[0][0]).toMatchObject({recipientFirstName:"Synthetic",recipientLastName:"Recipient"});
    response=await post(req(kind,{...fixtures[kind],recipientEmail:"qa@example.org"}));
    expect(response.status).toBe(201);expect(await response.json()).toMatchObject({emailDeliveryState:"SENT"});
    expect(state.send).toHaveBeenCalledWith(kind,"synthetic-code");
    state.issue.mockResolvedValue({kind:"replayed",code:"synthetic-code",emailDeliveryState:"SENT"});
    response=await post(req(kind,{...fixtures[kind],recipientEmail:"qa@example.org"}));
    expect(response.status).toBe(200);expect(await response.json()).toMatchObject({replayed:true,emailDeliveryState:"SENT"});
    expect(state.send).toHaveBeenCalledTimes(1);
  });
  it(kind+" rejects invalid, unconfirmed and unavailable art without issuing or sending",async()=>{
    expect((await post(req(kind,{...fixtures[kind],recipientEmail:"recipient@example.org,Other@example.org"}))).status).toBe(400);
    expect((await post(req(kind,{...fixtures[kind],recipientEmail:"qa@example.org"},false))).status).toBe(400);
    state.artwork.mockResolvedValue(false);
    expect((await post(req(kind,{...fixtures[kind],recipientEmail:"qa@example.org"}))).status).toBe(503);
    expect(state.issue).not.toHaveBeenCalled();expect(state.send).not.toHaveBeenCalled();
  });
 }
});
