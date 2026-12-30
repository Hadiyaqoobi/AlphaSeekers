import { formatCertificateName } from "@/lib/certificates/recipient-name";
import { createHash } from "node:crypto";

import { Prisma } from "@prisma/client";
import QRCode from "qrcode";

import type { ValidatedAppreciationDraft } from "@/lib/certificates/appreciation-fields";
import { APPRECIATION_LAYOUT_V3, type AppreciationPrintContent } from "@/lib/certificates/appreciation-types";
import {
  APPRECIATION_VERIFY_SELECT,
  generateAppreciationCode,
  normalizeAppreciationCode,
  toAppreciationVerification,
} from "@/lib/certificates/appreciation-verification";
import { certificateVerifyUrl } from "@/lib/platform/certificates";
import { readThroughPublicCache } from "@/lib/platform/public-cache";
import { prisma } from "@/lib/prisma";

const printSelect = {
  ...APPRECIATION_VERIFY_SELECT,
  layoutVersion: true,
  reason: true,
  instructorName: true,
  recipientEmail: true, emailDeliveryState: true,
} as const;

function printContent(row: Prisma.AppreciationCertificateGetPayload<{ select: typeof printSelect }>): AppreciationPrintContent {
  const { code, recipientFirstName, recipientLastName, awardDate, reason, instructorName, layoutVersion } = row;
  const modules = QRCode.create(certificateVerifyUrl(code), { errorCorrectionLevel: "M" }).modules;
  const qr = Array.from({ length: modules.size }, (_, y) =>
    Array.from({ length: modules.size }, (_, x) => modules.get(y, x) ? "1" : "0").join(""));
  return { code, recipientFirstName, recipientLastName, reason, instructorName, layoutVersion, awardDate: awardDate.toISOString().slice(0, 10), qr };
}

export async function issueAppreciation(draft: ValidatedAppreciationDraft, actorId: string, submissionId: string) {
  // Store the exact display names used by the shared draft parser and preview.
  // Case-only retries also match pre-change snapshots without rewriting them.
  draft = { ...draft, recipientFirstName: formatCertificateName(draft.recipientFirstName), recipientLastName: formatCertificateName(draft.recipientLastName) };
  // Same staff operation is idempotent even if two POSTs race; different
  // submission IDs allow distinct intentional awards for the same person.
  const id = createHash("sha256").update(JSON.stringify([actorId, submissionId])).digest("hex");
  const existing = async () => {
    const row = await prisma.appreciationCertificate.findUnique({ where: { id }, select: printSelect });
    if (!row) return null;
    if (row.revokedAt ||
        formatCertificateName(row.recipientFirstName) !== draft.recipientFirstName || formatCertificateName(row.recipientLastName) !== draft.recipientLastName ||
        row.recipientEmail !== draft.recipientEmail || row.reason !== draft.reason || row.instructorName !== draft.instructorName || row.awardDate.getTime() !== draft.awardDate.getTime()) {
      return { kind: "conflict" } as const;
    }
    return { kind: "replayed", code: row.code, emailDeliveryState: row.emailDeliveryState } as const;
  };
  const prior = await existing();
  if (prior) return prior;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = generateAppreciationCode();
    try {
      await prisma.appreciationCertificate.create({
        data: { ...draft, id, code, layoutVersion: APPRECIATION_LAYOUT_V3, issuedById: actorId, emailDeliveryState: draft.recipientEmail ? "CLAIMED" : null },
        select: { id: true },
      });
      return { kind: "issued", code } as const;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      const replay = await existing();
      if (replay) return replay;
    }
  }
  throw new Error("Could not allocate an Appreciation verification code");
}

export async function getAppreciationPrintForStaff(value: string) {
  const code = normalizeAppreciationCode(value);
  if (!code) return null;
  const row = await prisma.appreciationCertificate.findUnique({ where: { code }, select: printSelect });
  return row && !row.revokedAt ? printContent(row) : null;
}

export async function listAppreciationsForStaff() {
  const rows = await prisma.appreciationCertificate.findMany({
    select: APPRECIATION_VERIFY_SELECT, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take: 300,
  });
  return rows.map(toAppreciationVerification);
}

export async function revokeAppreciation(value: string, reason: string | null) {
  const code = normalizeAppreciationCode(value);
  if (!code) return null;
  const result = await prisma.appreciationCertificate.updateMany({
    where: { code, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason?.trim() || null },
  });
  if (result.count) return { code, changed: true };
  const row = await prisma.appreciationCertificate.findUnique({ where: { code }, select: { code: true } });
  return row ? { code, changed: false } : null;
}

export async function findAppreciationForVerify(value: string) {
  const code = normalizeAppreciationCode(value);
  if (!code) return null;
  // Cached via the standalone scope, with no stale validity on failed reload.
  return readThroughPublicCache("appreciation-certificates", code, async () => {
    const row = await prisma.appreciationCertificate.findUnique({ where: { code }, select: APPRECIATION_VERIFY_SELECT });
    return row ? toAppreciationVerification(row) : null;
  }, { shouldCache: Boolean, failClosed: true, maxTtlMs: 30_000 });
}
