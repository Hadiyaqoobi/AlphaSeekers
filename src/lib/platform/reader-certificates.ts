import { formatCertificateName } from "@/lib/certificates/recipient-name";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import { certificateVerifyUrl } from "@/lib/platform/certificates";
import { CURRENT_BOOK_READER_LAYOUT, type ReaderPrintContent, type ReaderVerification } from "@/lib/certificates/reader-types";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidatePublicCache, readThroughPublicCache } from "@/lib/platform/public-cache";
import { readerArtworkReady } from "@/lib/certificates/reader-artwork";
import type { ValidatedReaderDraft } from "@/lib/certificates/reader-fields";
import { generateReaderCode, normalizeReaderCode } from "@/lib/certificates/reader-verification";

// The library award is manual; there is no automatic ranking or assumption
// that only one award is allowed globally each month.
export async function issueReader(draft: ValidatedReaderDraft, actorId: string, submissionId: string) {
  // Store the exact display names used by the shared draft parser and preview.
  // Case-only retries also match pre-change snapshots without rewriting them.
  draft = { ...draft, recipientFirstName: formatCertificateName(draft.recipientFirstName), recipientLastName: formatCertificateName(draft.recipientLastName) };
  if (!(await readerArtworkReady())) return { kind: "unavailable" } as const;
  const id = createHash("sha256").update(JSON.stringify(["reader", actorId, submissionId])).digest("hex");
  const readExisting = async () => {
    const current = await prisma.bookReaderCertificate.findUnique({ where: { id } });
    if (!current) return null;
    if (current.revokedAt || formatCertificateName(current.recipientFirstName) !== draft.recipientFirstName ||
        formatCertificateName(current.recipientLastName) !== draft.recipientLastName || current.recipientEmail !== draft.recipientEmail || current.bookTitle !== draft.bookTitle ||
        current.authorName !== draft.authorName || current.readingMonth !== draft.readingMonth ||
        current.awardDate.getTime() !== draft.awardDate.getTime()) return { kind: "conflict" } as const;
    return { kind: "replayed", code: current.code, emailDeliveryState: current.emailDeliveryState } as const;
  };
  const existing = await readExisting();
  if (existing) return existing;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateReaderCode();
    try {
      await prisma.$transaction(async tx => {
        await tx.bookReaderCertificate.create({
          data: { id, code, ...draft, layoutVersion: CURRENT_BOOK_READER_LAYOUT, issuedById: actorId, emailDeliveryState: draft.recipientEmail ? "CLAIMED" : null },
        });
        await tx.auditLog.create({ data: {
          actorId, action: "certificate.issue", targetType: "BookReaderCertificate", targetId: code,
        } });
      });
      invalidatePublicCache("certificates");
      return { kind: "issued", code } as const;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      const replay = await readExisting();
      if (replay) return replay;
    }
  }
  throw new Error("Could not allocate reader verification code");
}
export async function findReaderForVerify(value: string) {
  const code = normalizeReaderCode(value);
  if (!code) return null;
  // No signatures, private artwork, actor, or revocation reasons on public route.
  return readThroughPublicCache("certificates", `reader:${code}`, () => prisma.bookReaderCertificate.findUnique({ where: { code }, select: {
    code: true, recipientFirstName: true, recipientLastName: true, readingMonth: true, awardDate: true, revokedAt: true,
  } }), { shouldCache: Boolean, failClosed: true, maxTtlMs: 30_000 });
}

export async function revokeReader(value: string, actorId: string, reason: string | null) {
  const code = normalizeReaderCode(value);
  if (!code) return null;
  const result = await prisma.$transaction(async tx => {
    const update = await tx.bookReaderCertificate.updateMany({
      where: { code, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: reason },
    });
    if (update.count) {
      await tx.auditLog.create({ data: {
        actorId, action: "certificate.revoke", targetType: "BookReaderCertificate", targetId: code,
      } });
      return { changed: true };
    }
    return (await tx.bookReaderCertificate.findUnique({ where: { code }, select: { code: true } })) ? { changed: false } : null;
  });
  if (result?.changed) invalidatePublicCache("certificates");
  return result;
}

export async function getReaderPrintForStaff(value: string): Promise<ReaderPrintContent | null> {
  const code = normalizeReaderCode(value);
  if(!code)return null;
  const row = await prisma.bookReaderCertificate.findUnique({where:{code},select:{
    code:true,recipientFirstName:true,recipientLastName:true,bookTitle:true,authorName:true,
    readingMonth:true,awardDate:true,layoutVersion:true,revokedAt:true,
  }});
  if(!row||row.revokedAt)return null;
  const {revokedAt: _revoked,awardDate,...content}=row;
  const modules=QRCode.create(certificateVerifyUrl(code),{errorCorrectionLevel:"M"}).modules;
  const qr=Array.from({length:modules.size},(_,y)=>Array.from({length:modules.size},(_,x)=>modules.get(y,x)?"1":"0").join(""));
  return {...content,awardDate:awardDate.toISOString().slice(0,10),qr};
}

export async function listReadersForStaff(): Promise<ReaderVerification[]> {
  const rows=await prisma.bookReaderCertificate.findMany({orderBy:[{issuedAt:"desc"},{id:"desc"}],take:300,
    select:{code:true,recipientFirstName:true,recipientLastName:true,readingMonth:true,awardDate:true,revokedAt:true}});
  return rows.map(row=>({kind:"BOOK_READER",code:row.code,recipientName:`${row.recipientFirstName} ${row.recipientLastName}`,readingMonth:row.readingMonth,
    awardDate:row.awardDate.toISOString().slice(0,10),revokedAt:row.revokedAt?.toISOString()??null}));
}
