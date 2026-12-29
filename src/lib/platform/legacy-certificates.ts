import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { z } from "zod";
import type { VerifiedCertificate } from "./certificates";

// The already-issued legacy paper certificate's exact record is supplied as a
// private runtime file, never embedded in source. Do not log or return the
// archive itself. A missing or altered file cannot affect generated codes.
const EXPECTED_SHA256 = "e66b3f46d16f8d20122e0a84d3daacdba5284e6281a6e1f0940d360308d7a024";
const DEFAULT_FILE = "/etc/secrets/alphaseekers-legacy-certificates-v1.json";
const LEGACY_CODE = /^AS-[A-Z0-9-]{1,80}$/;
const rowSchema = z.strictObject({
  kind: z.enum(["STUDENT_COMPLETION", "TEACHER_RECOGNITION"]),
  code: z.string().regex(LEGACY_CODE),
  recipientName: z.string().min(1),
  className: z.string(),
  teacherName: z.string(),
  detail: z.string().nullable(),
  hours: z.string().nullable(),
  issuedAt: z.string().datetime(),
  revokedAt: z.string().datetime().nullable(),
  legacyPdf: z.string().startsWith("/"),
  legacyRole: z.string(),
  legacyStart: z.string(),
});

export function parseLegacyCertificateArchive(data: Buffer, expectedSha256: string, code: string): VerifiedCertificate | null {
  if (data.length > 16384 || createHash("sha256").update(data).digest("hex") !== expectedSha256) return null;
  try {
    const archive = z.record(z.string().regex(LEGACY_CODE), rowSchema).safeParse(JSON.parse(data.toString("utf8")));
    if (!archive.success || Object.keys(archive.data).length !== 1 ||
      !Object.entries(archive.data).every(([key, value]) => key === value.code)) return null;
    return Object.hasOwn(archive.data, code) ? archive.data[code] : null;
  } catch {
    return null;
  }
}

export async function readLegacyCertificate(code: string): Promise<VerifiedCertificate | null> {
  if (!LEGACY_CODE.test(code)) return null;
  try {
    const path = process.env.LEGACY_CERTIFICATES_V1_PATH || DEFAULT_FILE;
    const info = await stat(path);
    if (!info.isFile() || info.size <= 0 || info.size > 16384) return null;
    return parseLegacyCertificateArchive(await readFile(path), EXPECTED_SHA256, code);
  } catch {
    return null;
  }
}
