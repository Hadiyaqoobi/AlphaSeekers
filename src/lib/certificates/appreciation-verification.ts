import { randomInt } from "node:crypto";

import type { Prisma } from "@prisma/client";

const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_PATTERN = /^AS-APP-[1-9]\d{3}(?:-[0-9A-HJKMNP-TV-Z]{4}){3}$/;

/**
 * Reserved namespace, separate from AS-<year> class awards and already-printed
 * manual certificates. 60 random bits plus a unique constraint at persistence.
 * A future issuer must retry a code collision; generating one does not issue it.
 */
export function generateAppreciationCode(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  if (!Number.isInteger(year) || year < 1000 || year > 9999) throw new RangeError("Invalid issuance year");
  const block = () => Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
  return `AS-APP-${year}-${block()}-${block()}-${block()}`;
}

export function normalizeAppreciationCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

// Deliberately select no printable reason/instructor, staff identity, internal
// id, or revocation note. A print/download flow must use its own private query.
export const APPRECIATION_VERIFY_SELECT = {
  code: true,
  recipientFirstName: true,
  recipientLastName: true,
  awardDate: true,
  revokedAt: true,
} as const satisfies Prisma.AppreciationCertificateSelect;

type VerificationRow = Prisma.AppreciationCertificateGetPayload<{ select: typeof APPRECIATION_VERIFY_SELECT }>;

export type AppreciationVerification = {
  kind: "APPRECIATION";
  code: string;
  recipientName: string;
  awardDate: string;
  revokedAt: string | null;
};

export function toAppreciationVerification(row: VerificationRow): AppreciationVerification {
  return {
    kind: "APPRECIATION",
    code: row.code,
    recipientName: `${row.recipientFirstName} ${row.recipientLastName}`,
    awardDate: row.awardDate.toISOString().slice(0, 10),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}
