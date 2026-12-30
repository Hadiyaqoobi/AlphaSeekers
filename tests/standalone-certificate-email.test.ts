import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
const state=vi.hoisted(()=>({ claim:vi.fn(), find:vi.fn(), send:vi.fn(), render:vi.fn(), appreciation:vi.fn(), reader:vi.fn(), artwork:vi.fn() }));
vi.mock("@/lib/prisma",()=>({prisma:{ appreciationCertificate:{updateMany:state.claim,findUnique:state.find},bookReaderCertificate:{updateMany:state.claim,findUnique:state.find} }}));
vi.mock("@/lib/integrations/notifications",()=>({sendDirectEmail:state.send}));
vi.mock("@/lib/platform/certificates",()=>({certificateVerifyUrl:(code:string)=>"https://example.invalid/en/verify/"+code}));
vi.mock("@/lib/platform/appreciation-certificates",()=>({getAppreciationPrintForStaff:state.appreciation}));
vi.mock("@/lib/platform/reader-certificates",()=>({getReaderPrintForStaff:state.reader}));
vi.mock("@/lib/certificates/appreciation-artwork",()=>({loadAppreciationArtwork:state.artwork}));
vi.mock("@/lib/certificates/reader-artwork",()=>({loadReaderArtwork:state.artwork}));
vi.mock("@/lib/certificates/standalone-email-render",()=>({renderStandaloneCertificate:state.render}));
import { emailStandaloneCertificate } from "@/lib/platform/standalone-certificate-email";
import { recipientEmailField } from "@/lib/certificates/recipient-email";
describe("standalone certificate transactional email",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    state.claim.mockResolvedValue({count:1});
    state.find.mockResolvedValue({recipientEmail:"qa@example.invalid",revokedAt:null});
    state.artwork.mockResolvedValue(Buffer.from("synthetic art"));
    state.appreciation.mockResolvedValue({code:"AS-APP-2026-0000-0000-0001",layoutVersion:2});
    state.reader.mockResolvedValue({code:"AS-READ-2026-0000-0000-0001",layoutVersion:1});
    state.render.mockResolvedValue(Buffer.from("synthetic flattened PNG"));
  });
  it("accepts optional blank and valid individual email only",()=>{
    for (const input of [undefined,"","   "]) expect(recipientEmailField.parse(input)).toBeNull();
    expect(recipientEmailField.parse("  name@example.org ")).toBe("name@example.org");
    for (const input of ["bad","bad@gmail.con","a@example.org,b@example.org","a@example.org\r\nBcc:x@example.org","Name <a@example.org>"])
      expect(recipientEmailField.safeParse(input).success).toBe(false);
  });
  for(const kind of ["appreciation","reader"] as const) {
    it("sends only the flattened server-issued attachment for "+kind,async()=>{
      expect(await emailStandaloneCertificate(kind,"synthetic-code")).toBe("SENT");
      expect(state.send).toHaveBeenCalledTimes(1);
      expect(state.send).toHaveBeenCalledWith("qa@example.invalid","Your AlphaSeekers certificate",expect.stringContaining("https://example.invalid/en/verify/synthetic-code"),
        {filename:"synthetic-code.png",content:Buffer.from("synthetic flattened PNG"),contentType:"image/png"});
      expect(state.claim.mock.calls[0][0].where).toMatchObject({emailDeliveryState:"CLAIMED",revokedAt:null});
      expect(state.claim.mock.calls[1][0].data).toEqual({emailDeliveryState:"SENT"});
    });
  }
  it.each([1,2])("binds Reader attachment rendering to issued version %i",async version=>{
    state.reader.mockResolvedValue({code:"synthetic-code",layoutVersion:version});
    expect(await emailStandaloneCertificate("reader","synthetic-code")).toBe("SENT");
    expect(state.artwork).toHaveBeenCalledWith(version);
    expect(state.render).toHaveBeenCalledWith("reader",Buffer.from("synthetic art"),{code:"synthetic-code",layoutVersion:version});
  });
  it("does not email another time after atomic claim is taken",async()=>{
    state.claim.mockResolvedValueOnce({count:0});
    expect(await emailStandaloneCertificate("reader","synthetic-code")).toBe("UNCONFIRMED");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("does not deliver a revoked award or unavailable artwork",async()=>{
    state.find.mockResolvedValueOnce({recipientEmail:"qa@example.invalid",revokedAt:new Date()});
    expect(await emailStandaloneCertificate("reader","synthetic-code")).toBe("FAILED");
    state.artwork.mockResolvedValueOnce(null);
    expect(await emailStandaloneCertificate("reader","synthetic-code")).toBe("FAILED");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("rejects an oversized flattened attachment before SMTP",async()=>{
    state.render.mockResolvedValue(Buffer.alloc(3 * 1024 * 1024 + 1));
    expect(await emailStandaloneCertificate("appreciation","synthetic-code")).toBe("FAILED");
    expect(state.send).not.toHaveBeenCalled();
  });
  it("surfaces unconfirmed SMTP failure and doesn't retry the SMTP call",async()=>{
    state.send.mockRejectedValue(new Error("synthetic ambiguous SMTP timeout"));
    expect(await emailStandaloneCertificate("appreciation","synthetic-code")).toBe("FAILED");
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.claim.mock.calls[1][0].data).toEqual({emailDeliveryState:"FAILED"});
  });
});
