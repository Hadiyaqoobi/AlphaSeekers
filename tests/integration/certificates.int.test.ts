/**
 * Issuing, verifying and cancelling certificates, against a REAL Postgres.
 *
 * Run: DATABASE_URL=postgresql://... RUN_DB_TESTS=1 npx vitest run tests/integration
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";
import {
  findCertificateForVerify,
  issueCertificates,
  issueManualCertificate,
  issueStandaloneCertificate,
  listAllCertificates,
  listClassCertificates,
  listUserCertificates,
  revokeCertificate,
  suggestCertificateDetails,
} from "@/lib/platform/certificates";

const shouldRun = process.env.RUN_DB_TESTS === "1";
const d = shouldRun ? describe : describe.skip;
const TAG = "certs";
const email = (s: string) => `${TAG}+${s}@example.invalid`;

async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: `${TAG}+` } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  if (ids.length) {
    await prisma.certificate.deleteMany({ where: { OR: [{ userId: { in: ids } }, { class: { teacherId: { in: ids } } }] } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.enrollment.deleteMany({ where: { class: { teacherId: { in: ids } } } });
    await prisma.session.deleteMany({ where: { class: { teacherId: { in: ids } } } });
    await prisma.class.deleteMany({ where: { teacherId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }
  await prisma.certificate.deleteMany({ where: { className: { startsWith: `${TAG} ` } } });
}

async function setup(slug: string) {
  const user = (s: string, role: "TEACHER" | "STUDENT" | "ADMIN") =>
    prisma.user.create({
      data: { name: `${TAG} ${s.toLowerCase()}`, email: email(`${slug}-${s}`), role, approvedAt: new Date() },
      select: { id: true, name: true },
    });
  const [teacher, staff, a, b, outsider] = await Promise.all([
    user("Teacher", "TEACHER"),
    user("Staff", "ADMIN"),
    user("Amina", "STUDENT"),
    user("Bilal", "STUDENT"),
    user("Outsider", "STUDENT"),
  ]);
  const klass = await prisma.class.create({
    data: {
      name: `${TAG} English ${slug}`,
      subjectCategory: "English",
      description: "fixture",
      teacherId: teacher.id,
      maxStudents: 10,
    },
    select: { id: true, name: true },
  });
  await prisma.enrollment.createMany({
    data: [
      { classId: klass.id, studentId: a.id, status: "ACTIVE" },
      { classId: klass.id, studentId: b.id, status: "ACTIVE" },
    ],
  });
  return { teacher, staff, a, b, outsider, klass };
}

d("certificates", () => {
  beforeEach(cleanup);
  afterAll(cleanup);

  it("issues to the chosen students and the teacher, with the wording copied onto each", async () => {
    const { teacher, staff, a, b, klass } = await setup("issue");

    const result = await issueCertificates({
      classId: klass.id,
      issuedById: staff.id,
      studentIds: [a.id, b.id],
      includeTeacher: true,
      length: " 8-week ",
      term: "Fall 2026",
      hours: "24 hours",
    });

    expect(result).toMatchObject({ ok: true, alreadyHad: 0 });
    if (!result.ok) return;
    expect(result.issued).toHaveLength(3);
    expect(result.issued.map(r => r.recipientName).sort()).toEqual(["Certs Amina", "Certs Bilal", "Certs Teacher"]);
    expect((await prisma.user.findUniqueOrThrow({where:{id:a.id}})).name).toBe(a.name);

    const rows = await listClassCertificates(klass.id);
    const forTeacher = rows.find((r) => r.userId === teacher.id);
    expect(forTeacher).toMatchObject({ kind: "TEACHER_RECOGNITION", recipientName: "Certs Teacher", detail: "Fall 2026", hours: "24 hours" });
    expect(await findCertificateForVerify(forTeacher!.code)).toMatchObject({ layoutVersion: 4 });
    const forA = rows.find((r) => r.userId === a.id);
    expect(forA).toMatchObject({
      kind: "STUDENT_COMPLETION",
      recipientName: "Certs Amina",
      className: klass.name,
      teacherName: teacher.name,
      detail: "8-week",
      hours: null,
    });
  });

  it("never issues a second valid certificate to the same person for the same class", async () => {
    const { staff, a, klass } = await setup("dupe");
    const input = { classId: klass.id, issuedById: staff.id, studentIds: [a.id], includeTeacher: false };

    await issueCertificates(input);
    const again = await issueCertificates(input);

    expect(again).toMatchObject({ ok: true, alreadyHad: 1, issued: [] });
    expect(await prisma.certificate.count({ where: { classId: klass.id } })).toBe(1);
  });

  it("refuses people who are not enrolled in the class", async () => {
    const { staff, outsider, klass } = await setup("outsider");

    const result = await issueCertificates({
      classId: klass.id,
      issuedById: staff.id,
      studentIds: [outsider.id],
      includeTeacher: false,
    });

    expect(result).toEqual({ ok: false, reason: "not-in-class" });
    expect(await prisma.certificate.count({ where: { classId: klass.id } })).toBe(0);
  });

  it("verifies by code, typed in any case, and shows a cancelled one as cancelled", async () => {
    const { staff, a, klass } = await setup("verify");
    const result = await issueCertificates({ classId: klass.id, issuedById: staff.id, studentIds: [a.id], includeTeacher: false });
    if (!result.ok) throw new Error("issue failed");
    const code = result.issued[0].code;

    const found = await findCertificateForVerify(code.toLowerCase());
    expect(found).toMatchObject({ code, recipientName: "Certs Amina", revokedAt: null, layoutVersion: 2 });

    await revokeCertificate(code, "Name was misspelled");
    // The write itself invalidates the public cache: no stale "verified".
    const after = await findCertificateForVerify(code);
    expect(after?.revokedAt).not.toBeNull();
    expect(await listUserCertificates(a.id)).toEqual([]);

    // Once cancelled, the person can be issued a fresh one.
    const reissued = await issueCertificates({ classId: klass.id, issuedById: staff.id, studentIds: [a.id], includeTeacher: false });
    expect(reissued).toMatchObject({ ok: true, alreadyHad: 0 });
    expect(await listUserCertificates(a.id)).toHaveLength(1);
  });

  it("keeps the original artwork for certificates written without an explicit layout", async () => {
    const code = ["AS", "2099", "TEST", "0002"].join("-");
    await prisma.certificate.create({
      data: { code, kind: "STUDENT_COMPLETION", recipientName: "historical lowercase", className: "QA_COURSE_101", teacherName: "QA_TEACHER_101" },
    });
    expect(await findCertificateForVerify(code)).toMatchObject({ code, layoutVersion: 1, recipientName: "historical lowercase" });
  });

  it("returns nothing for an unknown or malformed code, and keeps the hand-made one", async () => {
    expect(await findCertificateForVerify(["AS", "2099", "TEST", "9999"].join("-"))).toBeNull();
    expect(await findCertificateForVerify("not-a-code")).toBeNull();
    expect(await findCertificateForVerify("AS-LEGACY-SYNTHETIC")).toBeNull();
  });

  it("keeps verifying after the class and the account are deleted", async () => {
    const { staff, a, klass } = await setup("survive");
    const result = await issueCertificates({ classId: klass.id, issuedById: staff.id, studentIds: [a.id], includeTeacher: false });
    if (!result.ok) throw new Error("issue failed");

    await prisma.enrollment.deleteMany({ where: { classId: klass.id } });
    await prisma.class.delete({ where: { id: klass.id } });
    await prisma.user.delete({ where: { id: a.id } });

    expect(await findCertificateForVerify(result.issued[0].code)).toMatchObject({
      recipientName: "Certs Amina",
      className: klass.name,
    });
  });

  it("issues to someone typed in by hand who has no account, once per name", async () => {
    const { staff, klass, teacher } = await setup("manual");
    const input = {
      classId: klass.id,
      issuedById: staff.id,
      name: "  synthetic   recipient  ",
      email: "qa-person-102@example.invalid",
      kind: "STUDENT_COMPLETION" as const,
      length: "6-week",
    };

    const first = await issueManualCertificate(input);
    expect(first).toMatchObject({ ok: true, alreadyHad: 0 });
    if (!first.ok) return;
    expect(first.issued[0]).toMatchObject({ userId: null, email: "qa-person-102@example.invalid", recipientName: "Synthetic Recipient" });

    const found = await findCertificateForVerify(first.issued[0].code);
    expect(found).toMatchObject({ recipientName: "Synthetic Recipient", className: klass.name, teacherName: teacher.name, detail: "6-week" });

    // A double click, or the same name typed again in other case: not a second one.
    expect(await issueManualCertificate({ ...input, name: "SYNTHETIC RECIPIENT" })).toMatchObject({ ok: true, alreadyHad: 1, issued: [] });
  });

  it("links a typed-in email to its account, so it shows on their dashboard and is not issued twice", async () => {
    const { staff, a, klass } = await setup("manual-account");
    const account = await prisma.user.findUniqueOrThrow({ where: { id: a.id }, select: { email: true } });

    const typed = await issueManualCertificate({
      classId: klass.id,
      issuedById: staff.id,
      name: "QA_PERSON_103",
      email: account.email.toUpperCase(),
      kind: "STUDENT_COMPLETION",
    });
    expect(typed).toMatchObject({ ok: true, alreadyHad: 0 });
    expect(await listUserCertificates(a.id)).toHaveLength(1);

    // Ticking the same student in the list afterwards does not issue a duplicate.
    expect(
      await issueCertificates({ classId: klass.id, issuedById: staff.id, studentIds: [a.id], includeTeacher: false }),
    ).toMatchObject({ ok: true, alreadyHad: 1, issued: [] });
  });

  it("rejects a missing name or a broken email", async () => {
    const { staff, klass } = await setup("manual-bad");
    const base = { classId: klass.id, issuedById: staff.id, kind: "STUDENT_COMPLETION" as const };
    expect(await issueManualCertificate({ ...base, name: " a " })).toEqual({ ok: false, reason: "name-missing" });
    expect(await issueManualCertificate({ ...base, name: "QA_PERSON_INVALID_EMAIL", email: "not-an-email" })).toEqual({ ok: false, reason: "bad-email" });
    expect(await prisma.certificate.count({ where: { classId: klass.id } })).toBe(0);
  });

  it("issues without a class: the typed class and teacher are printed, and a repeat is not a second one", async () => {
    const { staff } = await setup("standalone");
    const input = {
      issuedById: staff.id,
      name: "synthetic recipient",
      kind: "STUDENT_COMPLETION" as const,
      className: `${TAG} QA_COURSE_104`,
      teacherName: "QA_TEACHER_104",
      length: "6-week",
    };

    const first = await issueStandaloneCertificate(input);
    expect(first).toMatchObject({ ok: true, alreadyHad: 0 });
    if (!first.ok) throw new Error("not issued");
    const code = first.issued[0].code;

    const row = await prisma.certificate.findUniqueOrThrow({ where: { code }, select: { classId: true, userId: true } });
    expect(row).toEqual({ classId: null, userId: null });
    expect(await findCertificateForVerify(code)).toMatchObject({
      recipientName: "Synthetic Recipient",
      className: `${TAG} QA_COURSE_104`,
      teacherName: "QA_TEACHER_104",
      detail: "6-week",
    });
    expect((await listAllCertificates()).some((c) => c.code === code)).toBe(true);

    // Same person, same course, other case: skipped. A different course is a new one.
    expect(
      await issueStandaloneCertificate({ ...input, name: "SYNTHETIC RECIPIENT", className: `${TAG} qa_course_104` }),
    ).toMatchObject({ ok: true, alreadyHad: 1, issued: [] });
    expect(await issueStandaloneCertificate({ ...input, className: `${TAG} QA_COURSE_105` })).toMatchObject({ ok: true, alreadyHad: 0 });

    // Once cancelled, it can be issued again.
    await revokeCertificate(code, null);
    expect(await issueStandaloneCertificate(input)).toMatchObject({ ok: true, alreadyHad: 0 });
  });

  it("without a class: a teacher's own certificate prints their name as teacher, and an email links the account", async () => {
    const { staff, teacher } = await setup("standalone-teacher");
    const account = await prisma.user.findUniqueOrThrow({ where: { id: teacher.id }, select: { email: true } });

    const result = await issueStandaloneCertificate({
      issuedById: staff.id,
      name: "synthetic teacher",
      email: account.email,
      kind: "TEACHER_RECOGNITION",
      className: `${TAG} QA_COURSE_106`,
      term: "Fall 2026",
      hours: "24 hours",
    });
    expect(result).toMatchObject({ ok: true, alreadyHad: 0 });
    if (!result.ok) throw new Error("not issued");
    expect(result.issued[0]).toMatchObject({ userId: teacher.id });
    expect(await findCertificateForVerify(result.issued[0].code)).toMatchObject({
      recipientName: "Synthetic Teacher",
      teacherName: "synthetic teacher",
      detail: "Fall 2026",
      hours: "24 hours",
    });
    expect(await listUserCertificates(teacher.id)).toHaveLength(1);
  });

  it("without a class: rejects a missing class name, or a student certificate with no teacher", async () => {
    const { staff } = await setup("standalone-bad");
    const base = { issuedById: staff.id, name: "QA_PERSON_106", kind: "STUDENT_COMPLETION" as const };
    expect(await issueStandaloneCertificate({ ...base, className: " ", teacherName: "QA_TEACHER_104" })).toEqual({
      ok: false,
      reason: "class-name-missing",
    });
    expect(await issueStandaloneCertificate({ ...base, className: `${TAG} English` })).toEqual({
      ok: false,
      reason: "teacher-name-missing",
    });
    expect(await prisma.certificate.count({ where: { className: { startsWith: `${TAG} ` } } })).toBe(0);
  });

  it("suggests length, term and hours from the sessions actually held", async () => {
    const { klass } = await setup("suggest");
    const start = new Date("2026-09-01T13:00:00Z");
    const week = 7 * 24 * 3600 * 1000;
    await prisma.session.createMany({
      data: [0, 1, 2, 3].map((i) => ({
        classId: klass.id,
        startTime: new Date(start.getTime() + i * week),
        endTime: new Date(start.getTime() + i * week + 90 * 60000),
      })),
    });
    // A cancelled session and a future one do not count.
    await prisma.session.create({
      data: { classId: klass.id, startTime: new Date("2026-09-30T13:00:00Z"), endTime: new Date("2026-09-30T14:00:00Z"), cancelled: true },
    });

    expect(await suggestCertificateDetails(klass.id, new Date("2026-10-01T00:00:00Z"))).toEqual({
      length: "4-week",
      term: "September 2026",
      hours: "6 hours",
    });
  });
});
