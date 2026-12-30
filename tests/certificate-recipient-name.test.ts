import { describe, expect, it } from "vitest";
import { formatCertificateName } from "@/lib/certificates/recipient-name";
import { appreciationDraft } from "@/lib/certificates/appreciation-fields";
import { readerDraft } from "@/lib/certificates/reader-fields";

describe("certificate-only recipient display names", () => {
  it.each([
    ["  synthetic recipient  ", "Synthetic Recipient"],
    ["SYNTHETIC RECIPIENT", "Synthetic Recipient"],
    ["anna-marie o’connor", "Anna-Marie O’Connor"],
    ["josé garcía", "José García"],
    ["McDonald van der Waals", "McDonald Van Der Waals"],
    ["مریم محمدی‌نژاد", "مریم محمدی‌نژاد"],
    ["ß", "ß"],
    ["QA_PERSON_001", "QA_PERSON_001"],
  ])("formats %s without altering spelling", (source, expected) => {
    expect(formatCertificateName(source)).toBe(expected);
    expect(formatCertificateName(expected)).toBe(expected);
  });
  it("shares the exact normalized draft names between preview and issuance, leaving award wording untouched", () => {
    const common = { recipientFirstName:"synthetic", recipientLastName:"RECIPIENT", awardDate:"2026-12-30" };
    expect(appreciationDraft.parse({ ...common, reason:"keep original casing", instructorName:"instructor name" }))
      .toMatchObject({ recipientFirstName:"Synthetic", recipientLastName:"Recipient", reason:"keep original casing", instructorName:"instructor name" });
    expect(readerDraft.parse({ ...common, bookTitle:"the book", authorName:"some author", readingMonth:"2026-12" }))
      .toMatchObject({ recipientFirstName:"Synthetic", recipientLastName:"Recipient", bookTitle:"the book", authorName:"some author" });
  });
});
