import type { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "@/lib/security/session";

const state = vi.hoisted(() => ({ user: null as SessionUser | null }));
const notification = vi.hoisted(() => ({ deliver: vi.fn() }));

vi.mock("@/lib/security/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/session")>();
  return { ...actual, getSessionUser: vi.fn(async () => state.user) };
});

vi.mock("@/lib/integrations/notifications", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/integrations/notifications")>();
  return { ...actual, deliverWithFallback: notification.deliver };
});

import { PATCH as correctTeacherName } from "@/app/api/admin/classes/[id]/teacher-name/route";
import { PATCH as patchClass } from "@/app/api/admin/classes/[id]/route";
import { getPublicClassForJoin } from "@/lib/platform/class-join";
import { getClassById } from "@/lib/platform/store";
import { prisma } from "@/lib/prisma";

const suite = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
const prefix = "class-teacher-int-";
const classId = prefix + "class";
const oldTeacher = prefix + "old";
const newTeacher = prefix + "replacement";
const editor = prefix + "editor";
const viewer = prefix + "viewer";
const learner = prefix + "learner";
const when = new Date("2030-01-01T12:00:00.000Z");

async function cleanup() {
  state.user = null;
  await prisma.auditLog.deleteMany({ where: { targetId: { in: [classId, oldTeacher] } } });
  await prisma.notification.deleteMany({ where: { userId: { startsWith: prefix } } });
  await prisma.class.deleteMany({ where: { id: classId } });
  await prisma.user.deleteMany({ where: { id: { startsWith: prefix } } });
}

function as(id: string, role: SessionUser["role"]) {
  state.user = { id, role, approved: true, email: id + "@example.invalid", name: null };
}

async function fixture() {
  const users: Array<Omit<Prisma.UserCreateManyInput, "email">> = [
    { id: oldTeacher, name: "QA_PERSON_050", role: "TEACHER" },
    { id: newTeacher, name: "QA_PERSON_051", role: "TEACHER" },
    { id: editor, name: "QA_PERSON_052", role: "ADMIN", accessLevel: "SUPPORT", permissions: ["classes.view", "classes.edit"] },
    { id: viewer, name: "QA_PERSON_053", role: "ADMIN", accessLevel: "SUPPORT", permissions: ["classes.view"] },
    { id: learner, name: "QA_PERSON_054", role: "STUDENT" },
  ];
  await prisma.user.createMany({
    data: users.map((user) => ({ ...user, approvedAt: new Date(), email: user.id + "@example.invalid" })),
  });
  await prisma.class.create({
    data: {
      id: classId,
      name: "QA_PERSON_062",
      subjectCategory: "English",
      description: "No production records",
      teacherId: oldTeacher,
      maxStudents: 20,
      schedulePreference: "Tue 6:00 PM",
      startDate: new Date("2030-01-01"),
      endDate: new Date("2030-01-31"),
      sessions: {
        create: {
          id: prefix + "session",
          startTime: when,
          endTime: new Date(when.getTime() + 60 * 60 * 1000),
          meetLink: "https://meet.google.com/synthetic-link",
          meetLinkStatus: "GENERATED",
          googleEventId: "synthetic-existing-event",
          googleCalendarId: "synthetic-calendar",
        },
      },
      enrollments: { create: { studentId: learner, status: "ACTIVE" } },
    },
  });
}

function reassign(teacherId: string) {
  return patchClass(new NextRequest("http://localhost/api/admin/classes/" + classId, {
    method: "PATCH",
    body: JSON.stringify({ teacherId }),
    headers: { "Content-Type": "application/json" },
  }), { params: { id: classId } });
}

suite("reassign an existing class to a different teacher", () => {
  beforeEach(async () => {
    await cleanup();
    notification.deliver.mockReset().mockResolvedValue([{ channel: "EMAIL", status: "SENT" }]);
    await fixture();
  });
  afterAll(cleanup);

  it("corrects the assigned teacher's account name without reassigning or notifying anyone", async () => {
    const edit = (teacherId: string, name: string) =>
      correctTeacherName(new NextRequest("http://localhost/api/admin/classes/" + classId + "/teacher-name", {
        method: "PATCH", body: JSON.stringify({ teacherId, name }),
        headers: { "Content-Type": "application/json" },
      }), { params: { id: classId } });
    const before = await prisma.user.findUniqueOrThrow({ where: { id: oldTeacher } });
    const sessions = await prisma.session.findMany({ where: { classId } });
    const enrollments = await prisma.enrollment.findMany({ where: { classId } });
    as(viewer, "ADMIN");
    expect((await edit(oldTeacher, "Corrected")).status).toBe(403);
    as(editor, "ADMIN");
    expect((await edit(newTeacher, "Corrected")).status).toBe(409);
    expect((await edit(oldTeacher, "QA_PERSON_117")).status).toBe(200);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: oldTeacher } })).toMatchObject({
      id: before.id, email: before.email, role: before.role, name: "QA_PERSON_117",
    });
    expect(await getClassById(classId)).toMatchObject({ teacherId: oldTeacher, teacherName: "QA_PERSON_117" });
    expect(await prisma.session.findMany({ where: { classId } })).toEqual(sessions);
    expect(await prisma.enrollment.findMany({ where: { classId } })).toEqual(enrollments);
    expect(notification.deliver).not.toHaveBeenCalled();
    expect(await prisma.auditLog.count({ where: { targetId: oldTeacher, action: "teacher.name.correct" } })).toBe(1);
  });

  it("rejects visitors, the current teacher, and staff without classes.edit", async () => {
    expect((await reassign(newTeacher)).status).toBe(401);
    as(oldTeacher, "TEACHER");
    expect((await reassign(newTeacher)).status).toBe(403);
    as(viewer, "ADMIN");
    expect((await reassign(newTeacher)).status).toBe(403);
    expect((await prisma.class.findUniqueOrThrow({ where: { id: classId } })).teacherId).toBe(oldTeacher);
    expect(notification.deliver).not.toHaveBeenCalled();
  });

  it("rejects a nonexistent user or a nonteacher without changing the class", async () => {
    as(editor, "ADMIN");
    for (const target of [learner, prefix + "missing"]) {
      const response = await reassign(target);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ message: "teacherId: choose a teacher from the list." });
    }
    expect((await prisma.class.findUniqueOrThrow({ where: { id: classId } })).teacherId).toBe(oldTeacher);
    expect(notification.deliver).not.toHaveBeenCalled();
  });

  it("reassigns with classes.edit, preserves dates, schedule, sessions and enrollment, and logs and notifies once", async () => {
    as(editor, "ADMIN");
    const where = { classId };
    const sessions = await prisma.session.findMany({ where });
    const roster = await prisma.enrollment.findMany({ where });

    const saved = await reassign(newTeacher);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      teacherId: newTeacher,
      startDate: "2030-01-01",
      endDate: "2030-01-31",
      schedulePreference: "Tue 6:00 PM",
    });
    expect(await prisma.session.findMany({ where })).toEqual(sessions);
    expect(await prisma.enrollment.findMany({ where })).toEqual(roster);
    expect(await getClassById(classId)).toMatchObject({ teacherName: "QA_PERSON_051", enrolledCount: 1 });
    expect(await getPublicClassForJoin(classId)).toMatchObject({ teacherName: "QA_PERSON_051" });
    expect(notification.deliver).toHaveBeenCalledTimes(1);
    expect(notification.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ userId: newTeacher, email: newTeacher + "@example.invalid" }),
      expect.stringContaining("QA_PERSON_062"),
    );
    expect(await prisma.auditLog.findMany({ where: { targetId: classId } })).toMatchObject([{
      actorId: editor,
      action: "class.teacher_change",
      details: JSON.stringify({ from: oldTeacher, to: newTeacher }),
    }]);
    expect((await reassign(newTeacher)).status).toBe(200);
    expect(notification.deliver).toHaveBeenCalledTimes(1);
    expect(await prisma.auditLog.count({ where: { targetId: classId } })).toBe(1);
  });

  it("keeps the saved assignment if new-teacher notification delivery fails", async () => {
    as(editor, "ADMIN");
    notification.deliver.mockRejectedValueOnce(new Error("synthetic notification outage"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await reassign(newTeacher)).status).toBe(200);
      expect((await prisma.class.findUniqueOrThrow({ where: { id: classId } })).teacherId).toBe(newTeacher);
      expect(notification.deliver).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
