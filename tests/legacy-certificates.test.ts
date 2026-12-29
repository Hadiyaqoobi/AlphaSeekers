import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseLegacyCertificateArchive, readLegacyCertificate } from "@/lib/platform/legacy-certificates";

const code = "AS-LEGACY-SYNTHETIC";
const record = {
  kind: "TEACHER_RECOGNITION", code, recipientName: "QA_PERSON_501",
  className: "QA_COURSE_501", teacherName: "", detail: null, hours: null,
  issuedAt: "2026-01-01T00:00:00.000Z", revokedAt: null,
  legacyPdf: "/certificates/synthetic.pdf", legacyRole: "Synthetic role", legacyStart: "January 2026",
} as const;
const encode = (v: unknown) => Buffer.from(JSON.stringify(v));
const digest = (v: Buffer) => createHash("sha256").update(v).digest("hex");

describe("private legacy certificate archive", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("preserves the exact historical record but only matches the requested code", () => {
    const bytes = encode({ [code]: record });
    expect(parseLegacyCertificateArchive(bytes, digest(bytes), code)).toEqual(record);
    expect(parseLegacyCertificateArchive(bytes, digest(bytes), "AS-LEGACY-OTHER")).toBeNull();
    expect(parseLegacyCertificateArchive(bytes, digest(bytes), "__proto__")).toBeNull();
  });
  it("rejects altered bytes, malformed shape, duplicate records and key mismatch", () => {
    const bytes = encode({ [code]: record });
    expect(parseLegacyCertificateArchive(bytes, "0".repeat(64), code)).toBeNull();
    for (const malformed of [{ [code]: { ...record, privateNote: "synthetic" } }, { ["AS-OTHER"]: record }, { [code]: record, ["AS-OTHER"]: { ...record, code: "AS-OTHER" } }]) {
      const b = encode(malformed);
      expect(parseLegacyCertificateArchive(b, digest(b), code)).toBeNull();
    }
  });
  it("fails closed for a missing or substituted runtime file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "legacy-cert-qa-"));
    try {
      const path = join(dir, "archive.json");
      vi.stubEnv("LEGACY_CERTIFICATES_V1_PATH", path);
      expect(await readLegacyCertificate(code)).toBeNull();
      await writeFile(path, encode({ [code]: record }));
      expect(await readLegacyCertificate(code)).toBeNull();
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
