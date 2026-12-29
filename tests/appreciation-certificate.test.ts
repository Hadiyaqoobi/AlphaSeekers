import { describe, expect, it } from "vitest";

import {
  APPRECIATION_FIELDS_LIMITS,
  BLANK_APPRECIATION_DRAFT,
  appreciationDraft,
  parseAppreciationAwardDate,
} from "@/lib/certificates/appreciation-fields";
import {
  APPRECIATION_VERIFY_SELECT,
  generateAppreciationCode,
  normalizeAppreciationCode,
  toAppreciationVerification,
} from "@/lib/certificates/appreciation-verification";

const validDraft = {
  recipientFirstName: "Synthetic",
  recipientLastName: "Recipient",
  reason: "For making the discussion welcoming.\n\nبا سپاس از همکاری شما.",
  awardDate: "2028-02-29",
};

describe("Standalone Appreciation print inputs", () => {
  it("starts with blank inputs, no sample reason and no issue code", () => {
    expect(BLANK_APPRECIATION_DRAFT).toEqual({
      recipientEmail: "", recipientFirstName: "", recipientLastName: "", reason: "", awardDate: "", instructorName: "",
    });
    expect(appreciationDraft.safeParse(BLANK_APPRECIATION_DRAFT).success).toBe(false);
    expect(appreciationDraft.safeParse({ ...validDraft, code: "ignored" }).success).toBe(false);
    expect(appreciationDraft.safeParse({ ...validDraft, className: "placeholder" }).success).toBe(false);
  });

  it("keeps manually written bilingual wording and paragraph breaks", () => {
    const result = appreciationDraft.parse({ ...validDraft, reason: `  ${validDraft.reason.replace(/\n/g, "\r\n")}  ` });
    expect(result.reason).toBe(validDraft.reason);
    expect(result.instructorName).toBeNull();
  });

  it("accepts first/last names and an optional instructor without a fake class or user", () => {
    const name = { recipientFirstName: "مریم", recipientLastName: "محمدی‌نژاد" };
    expect(appreciationDraft.parse({ ...validDraft, ...name, instructorName: "  Optional instructor  " }))
      .toMatchObject({ ...name, instructorName: "Optional instructor" });
    expect(appreciationDraft.parse({ ...validDraft, instructorName: "   " }).instructorName).toBeNull();
    expect(appreciationDraft.parse({ ...validDraft, instructorName: null }).instructorName).toBeNull();
  });

  it("rejects blank, multiline-name, overlength and unsafe control characters rather than truncating", () => {
    for (const draft of [
      { ...validDraft, recipientFirstName: " " },
      { ...validDraft, recipientLastName: "First\nSecond" },
      { ...validDraft, recipientFirstName: "a".repeat(APPRECIATION_FIELDS_LIMITS.namePart + 1) },
      { ...validDraft, reason: " " },
      { ...validDraft, reason: "\u0000doesn't round-trip in PostgreSQL" },
      { ...validDraft, reason: "a".repeat(APPRECIATION_FIELDS_LIMITS.reason + 1) },
      { ...validDraft, instructorName: "a".repeat(APPRECIATION_FIELDS_LIMITS.instructorName + 1) },
    ]) expect(appreciationDraft.safeParse(draft).success).toBe(false);
  });

  it("keeps award dates as calendar days independent of local offset", () => {
    expect(parseAppreciationAwardDate("2028-02-29")?.toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(parseAppreciationAwardDate("2027-02-29")).toBeNull();
    expect(parseAppreciationAwardDate("2028-04-31")).toBeNull();
    expect(parseAppreciationAwardDate("2028-2-29")).toBeNull();
    expect(parseAppreciationAwardDate("2028-02-29T23:00:00-05:00")).toBeNull();
  });
});

describe("Appreciation verification foundation", () => {
  it("uses a separate code namespace, accepts case-insensitive paste and rejects legacy codes", () => {
    // Local date is Dec. 31, UTC issuance year has already advanced.
    const now = new Date("2026-12-31T23:30:00-05:00");
    const code = generateAppreciationCode(now);
    expect(code).toMatch(/^AS-APP-2027(?:-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(normalizeAppreciationCode(` ${code.toLowerCase()} `)).toBe(code);
    expect(normalizeAppreciationCode("AS-APP-2027-5O00-0000-0000")).toBeNull();
    expect(normalizeAppreciationCode("AS-2027-1234-5678")).toBeNull();
    expect(normalizeAppreciationCode("AS-TEACH-2026-HN-8F4C")).toBeNull();
  });

  it("returns only fields allowed on a public verification page, even if handed a richer row", () => {
    const row = {
      code: "AS-APP-2028-0000-0000-0001",
      recipientFirstName: "Synthetic",
      recipientLastName: "Recipient",
      awardDate: new Date("2028-02-29T00:00:00.000Z"),
      revokedAt: new Date("2028-06-01T12:00:00.000Z"),
      reason: "Private print wording",
      instructorName: "Private instructor",
      revokedReason: "Private cancellation note",
      issuedById: "Private staff identifier",
      layoutVersion: 99,
    };
    expect(Object.keys(APPRECIATION_VERIFY_SELECT).sort()).toEqual([
      "awardDate", "code", "recipientFirstName", "recipientLastName", "revokedAt",
    ]);
    expect(toAppreciationVerification(row)).toEqual({
      kind: "APPRECIATION", code: row.code, recipientName: "Synthetic Recipient",
      awardDate: "2028-02-29", revokedAt: "2028-06-01T12:00:00.000Z",
    });
  });
});
