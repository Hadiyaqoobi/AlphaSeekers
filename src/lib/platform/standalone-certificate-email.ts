import "server-only";
import { prisma } from "@/lib/prisma";
import { certificateVerifyUrl } from "@/lib/platform/certificates";
import { sendDirectEmail } from "@/lib/integrations/notifications";
import { getAppreciationPrintForStaff } from "./appreciation-certificates";
import { getReaderPrintForStaff } from "./reader-certificates";
import { loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";
import { loadReaderArtwork } from "@/lib/certificates/reader-artwork";
import { renderStandaloneCertificate } from "@/lib/certificates/standalone-email-render";

/** Atomically claim delivery before calling SMTP. Only the winning newly
 * issued request calls this; the second claim also defends direct/reentrant
 * calls. SMTP has no idempotency API: never auto-retry a claimed/ambiguous send.
 * Confirmed failure is surfaced so staff can manually deliver the existing
 * certificate rather than issuing a duplicate. */
export async function emailStandaloneCertificate(kind: "appreciation"|"reader", code: string): Promise<string> {
  const where = { code, revokedAt: null, emailDeliveryState: "CLAIMED", recipientEmail: { not: null } };
  const claim = kind === "appreciation"
    ? await prisma.appreciationCertificate.updateMany({where,data:{emailDeliveryState:"SENDING"}})
    : await prisma.bookReaderCertificate.updateMany({where,data:{emailDeliveryState:"SENDING"}});
  if (!claim.count) return "UNCONFIRMED";
  let state = "FAILED";
  try {
    const recipient = kind === "appreciation"
      ? await prisma.appreciationCertificate.findUnique({where:{code},select:{ recipientEmail:true,revokedAt:true }})
      : await prisma.bookReaderCertificate.findUnique({where:{code},select:{ recipientEmail:true,revokedAt:true }});
    if (!recipient?.recipientEmail || recipient.revokedAt) throw new Error("Certificate not deliverable");
    let png: Buffer;
    if (kind === "appreciation") {
      const [art,content] = await Promise.all([loadAppreciationArtwork(),getAppreciationPrintForStaff(code)]);
      if (!art || !content) throw new Error("Certificate artwork unavailable");
      png = await renderStandaloneCertificate(kind,art,content);
    } else {
      const content = await getReaderPrintForStaff(code);
      const art = content ? await loadReaderArtwork(content.layoutVersion) : null;
      if (!art || !content) throw new Error("Certificate artwork unavailable");
      png = await renderStandaloneCertificate(kind,art,content);
    }
    if (png.length === 0 || png.length > 3 * 1024 * 1024) throw new Error("Certificate attachment too large");
    // Check revocation immediately before send (a later revocation cannot
    // recall an already delivered attachment; its QR will report revocation).
    const fresh = kind === "appreciation"
      ? await prisma.appreciationCertificate.findUnique({where:{code},select:{revokedAt:true}})
      : await prisma.bookReaderCertificate.findUnique({where:{code},select:{revokedAt:true}});
    if (!fresh || fresh.revokedAt) throw new Error("Certificate revoked");
    await sendDirectEmail(recipient.recipientEmail,"Your AlphaSeekers certificate",
      "Congratulations! Your AlphaSeekers certificate is attached.\n\nVerify its validity at any time: " + certificateVerifyUrl(code),
      { filename: code + ".png",content:png,contentType:"image/png" });
    state = "SENT";
  } catch {
    // Never log recipient addresses, private reason, artwork, or SMTP payload.
  }
  try {
    if (kind === "appreciation") await prisma.appreciationCertificate.updateMany({where:{code,emailDeliveryState:"SENDING"},data:{emailDeliveryState:state}});
    else await prisma.bookReaderCertificate.updateMany({where:{code,emailDeliveryState:"SENDING"},data:{emailDeliveryState:state}});
  } catch { /* Claim remains SENDING; no retry and staff sees unconfirmed. */ }
  return state;
}
