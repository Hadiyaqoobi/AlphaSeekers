import { describe, expect, it } from "vitest";

import {
  certificateLayout,
  usesRevisedCertificateLayout,
  CURRENT_CERTIFICATE_LAYOUT_VERSION,
  fitSize,
  issuanceLayoutVersion,
  TEACHER_CERTIFICATE_LAYOUT_V3,
  TEACHER_CERTIFICATE_LAYOUT_V4,
  formatIssuedDate,
  studentSentence,
  teacherDetailLine,
  withArticle,
  type CertificateContent,
} from "@/lib/certificates/layout";
import { generateCertificateCode, normalizeCertificateCode } from "@/lib/platform/certificates";

const student: CertificateContent = {
  kind: "STUDENT_COMPLETION",
  code: ["AS", "2099", "TEST", "0001"].join("-"),
  recipientName: "QA_PERSON_001",
  className: "QA_COURSE_001",
  teacherName: "QA_TEACHER_002",
  detail: "8-week",
  hours: null,
  issuedAt: "2026-10-15T09:00:00.000Z",
};

describe("certificate codes", () => {
  it("look like AS-<year>-XXXX-XXXX without the look-alike letters", () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateCertificateCode(new Date("2026-10-15T00:00:00Z"));
      expect(code).toMatch(/^AS-2026-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    }
  });

  it("accept a code typed by hand: any case, spaces, O for 0 and I or L for 1", () => {
    expect(normalizeCertificateCode([" as", "2099", "test", "0001 "].join("-"))).toBe(["AS", "2099", "TEST", "0001"].join("-"));
    expect(normalizeCertificateCode(["AS", "2099", "OOIL", "3XPD"].join("-"))).toBe(["AS", "2099", "0011", "3XPD"].join("-"));
    expect(normalizeCertificateCode(["AS", "2099", "TEST%200001"].join("-"))).toBe(["AS", "2099", "TEST0001"].join("-"));
  });

  it("leave hand-made legacy IDs alone", () => {
    expect(normalizeCertificateCode("AS-LEGACY-SYNTHETIC")).toBe("AS-LEGACY-SYNTHETIC");
  });
});

describe("certificate wording", () => {
  it("follows the approved design's sentence", () => {
    expect(studentSentence(student)).toEqual([
      "for successfully completing the QA_COURSE_001,",
      "an 8-week course taught by QA_TEACHER_002.",
    ]);
    expect(studentSentence({ ...student, detail: "6-week" })[1]).toBe("a 6-week course taught by QA_TEACHER_002.");
    expect(studentSentence({ ...student, detail: null })[1]).toBe("a course taught by QA_TEACHER_002.");
  });

  it("uses an before a vowel sound", () => {
    expect(withArticle("11-week")).toBe("an 11-week");
    expect(withArticle("12-week")).toBe("a 12-week");
    expect(withArticle("eight-week")).toBe("an eight-week");
  });

  it("drops empty teacher fields instead of printing blanks", () => {
    const teacher = { ...student, kind: "TEACHER_RECOGNITION" as const, detail: "Fall 2026", hours: null };
    expect(teacherDetailLine(teacher)).toBe("QA_COURSE_001  ·  Fall 2026");
  });

  it("prints the date the way the design shows it (Year/MM/Day)", () => {
    expect(formatIssuedDate("2026-01-05T23:00:00.000Z")).toBe("2026/01/05");
  });
});

describe("certificate layout", () => {
  it("uses the landscape design for students and the portrait one for teachers", () => {
    expect(certificateLayout(student)).toMatchObject({ width: 2000, height: 1414 });
    expect(certificateLayout({ ...student, kind: "TEACHER_RECOGNITION" })).toMatchObject({ width: 1414, height: 2000 });
  });

  it("prints the code and the verify address under the QR code", () => {
    const texts = certificateLayout(student).lines.map((line) => line.text);
    expect(texts).toContain(student.code);
    expect(texts).toContain("alphaseekers.org/verify");
    expect(texts).toContain("Date: 2026/10/15");
  });

  it("shrinks a long name so it stays inside the border", () => {
    const long = certificateLayout({ ...student, recipientName: "QA_NAME_001 QA_NAME_002 QA_NAME_003 QA_NAME_0004" });
    const name = long.lines[0];
    expect(name.size).toBeLessThan(110);
    expect(name.text.length * 0.42 * name.size).toBeLessThanOrEqual(name.maxWidth + 1);
    expect(fitSize("QA_001", 110, 1150, "script")).toBe(110);
  });

  it("keeps historical layouts and selects the revised artwork for newly issued certificates", () => {
    for (const kind of ["STUDENT_COMPLETION", "TEACHER_RECOGNITION"] as const) {
      const old = certificateLayout({ ...student, kind, layoutVersion: 1 });
      const updated = certificateLayout({ ...student, kind, layoutVersion: CURRENT_CERTIFICATE_LAYOUT_VERSION });
      expect(certificateLayout({ ...student, kind })).toEqual(old);
      expect(certificateLayout({ ...student, kind, layoutVersion: 99 })).toEqual(old);
      expect(updated.background).toMatch(/-v2\.jpg$/);
      expect(updated.lines[0].y).toBeGreaterThan(old.lines[0].y);
      expect(updated.lines.map(({ text }) => text)).toEqual(old.lines.map(({ text }) => text));
      const verify = updated.lines.find(({ text }) => text === student.code)!;
      if (kind === "STUDENT_COMPLETION") {
        expect(updated.qr.y).toBeGreaterThan(old.qr.y);
        expect(verify.y + verify.size / 2).toBeLessThan(updated.qr.y);
      } else {
        expect(verify.y).toBeLessThan(old.lines.find(({ text }) => text === student.code)!.y);
      }
    }
  });

  it("moves only newly issued teacher QR codes between the signatures", () => {
    const teacher = { ...student, kind: "TEACHER_RECOGNITION" as const };
    const v1 = certificateLayout({ ...teacher, layoutVersion: 1 });
    const v2 = certificateLayout({ ...teacher, layoutVersion: 2 });
    expect(v1.qr).toEqual({ x: 625, y: 1609, size: 143 });
    expect(v2.qr).toEqual({ x: 635, y: 1609, size: 143 });
    expect(issuanceLayoutVersion(teacher.kind)).toBe(TEACHER_CERTIFICATE_LAYOUT_V4);
    expect(issuanceLayoutVersion(student.kind)).toBe(2);
    const v3 = certificateLayout({ ...teacher, layoutVersion: TEACHER_CERTIFICATE_LAYOUT_V3 });
    const v4 = certificateLayout({ ...teacher, layoutVersion: issuanceLayoutVersion(teacher.kind) });
    expect(v3.background).toBe(v2.background);
    expect(v3.qr).toEqual({ x: 635, y: 1340, size: 143 });
    expect(v4.qr).toEqual({ x: 635, y: 1298, size: 143 });
    expect(v4.background).toBe(v3.background);
    expect(v4.lines.map(line => line.text)).toEqual(v3.lines.map(line => line.text));
    expect(v4.lines.find(line => line.text === teacher.code)!.y).toBeGreaterThan(v4.qr.y + v4.qr.size);
    expect(v4.lines.filter(line => !["Verify this certificate", teacher.code, "alphaseekers.org/verify"].includes(line.text))).toEqual(v3.lines.filter(line => !["Verify this certificate", teacher.code, "alphaseekers.org/verify"].includes(line.text)));
    expect(v3.lines.map(line => line.text)).toEqual(v2.lines.map(line => line.text));
    expect(v3.qr.x).toBeGreaterThan(595);
    expect(v3.qr.x + v3.qr.size).toBeLessThan(850);
    expect(v3.lines.find(line => line.text === teacher.code)!.y).toBeGreaterThan(v3.qr.y + v3.qr.size);
  });

  it("keeps every line inside the template", () => {
    for (const kind of ["STUDENT_COMPLETION", "TEACHER_RECOGNITION"] as const) {
      const layout = certificateLayout({ ...student, kind });
      for (const line of layout.lines) {
        expect(line.x).toBeGreaterThan(0);
        expect(line.x).toBeLessThan(layout.width);
        expect(line.y).toBeGreaterThan(0);
        expect(line.y).toBeLessThan(layout.height);
      }
      expect(layout.qr.x + layout.qr.size).toBeLessThan(layout.width);
      expect(layout.qr.y + layout.qr.size).toBeLessThan(layout.height);
    }
  });
});

describe("certificate print layout compatibility", () => {
  it("fills the page for revised teacher v2 through v4, preserving legacy and student rules", () => {
    const teacher = { ...student, kind: "TEACHER_RECOGNITION" as const };
    expect(usesRevisedCertificateLayout(teacher)).toBe(false);
    expect(usesRevisedCertificateLayout({ ...teacher, layoutVersion: 1 })).toBe(false);
    expect(usesRevisedCertificateLayout({ ...teacher, layoutVersion: 2 })).toBe(true);
    expect(usesRevisedCertificateLayout({ ...teacher, layoutVersion: 3 })).toBe(true);
    expect(usesRevisedCertificateLayout({ ...teacher, layoutVersion: 4 })).toBe(true);
    expect(usesRevisedCertificateLayout(student)).toBe(false);
    expect(usesRevisedCertificateLayout({ ...student, layoutVersion: 1 })).toBe(false);
    expect(usesRevisedCertificateLayout({ ...student, layoutVersion: 2 })).toBe(true);
    expect(usesRevisedCertificateLayout({ ...student, layoutVersion: 3 })).toBe(false);
    expect(usesRevisedCertificateLayout({ ...student, layoutVersion: 4 })).toBe(false);
    expect(certificateLayout({ ...teacher, layoutVersion: 3 }).qr).toEqual({ x: 635, y: 1340, size: 143 });
  });
});
