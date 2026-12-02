import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionUser } from "@/lib/security/session";

const state = vi.hoisted(() => ({
  user: null as SessionUser | null,
  beforeUpdate: null as ((id: string) => Promise<void>) | null,
}));

vi.mock("@/lib/security/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/session")>();
  return { ...actual, getSessionUser: vi.fn(async () => state.user) };
});

vi.mock("@/lib/integrations/notifications", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/integrations/notifications")>();
  return { ...actual, deliverWithFallback: vi.fn(async () => []) };
});

vi.mock("@/lib/platform/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/store")>();
  return {
    ...actual,
    updateClass: async (...args: Parameters<typeof actual.updateClass>) => {
      await state.beforeUpdate?.(args[0]);
      return actual.updateClass(...args);
    },
  };
});

import { POST as postAdminClass } from "@/app/api/admin/classes/route";
import { PATCH as patchClass } from "@/app/api/admin/classes/[id]/route";
import { POST as postStaffClass } from "@/app/api/staff/classes/route";
import { getPublicClassForJoin } from "@/lib/platform/class-join";
import { getClassById } from "@/lib/platform/store";
import { prisma } from "@/lib/prisma";

const d = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
const prefix = "class-period-test+";

async function cleanup() {
  state.user = null;
  state.beforeUpdate = null;
  await prisma.session.deleteMany({ where: { class: { teacher: { email: { startsWith: prefix } } } } });
  await prisma.class.deleteMany({ where: { teacher: { email: { startsWith: prefix } } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } });
}

async function fixture() {
  const [admin, teacher] = await Promise.all([
    prisma.user.create({
      data: { name: "Date Admin", email: prefix + "admin@example.com", role: "ADMIN", accessLevel: "SUPER_ADMIN", approvedAt: new Date() },
    }),
    prisma.user.create({
      data: { name: "Date Teacher", email: prefix + "teacher@example.com", role: "TEACHER", approvedAt: new Date() },
    }),
  ]);
  state.user = { id: admin.id, role: admin.role, approved: true, email: admin.email, name: admin.name };
  return {
    name: "Class dates fixture",
    subjectCategory: "English",
    description: "Synthetic class",
    teacherId: teacher.id,
    days: ["Tue"],
    time: "18:00",
  };
}

function request(path: string, method: string, value: object) {
  return new NextRequest("http://localhost" + path, {
    method,
    body: JSON.stringify(value),
    headers: { "Content-Type": "application/json" },
  });
}

function changeDate(id: string, value: object) {
  return patchClass(request("/api/admin/classes/" + id, "PATCH", value), { params: { id } });
}

d("class dates through real routes and Postgres", () => {
  beforeEach(cleanup);
  afterAll(cleanup);

  it("stores optional dates through both creation paths without changing enrollment or booked sessions", async () => {
    const body = await fixture();
    const legacy = await postAdminClass(request("/api/admin/classes", "POST", { ...body, days: ["Wed"] }));
    expect(legacy.status).toBe(201);
    expect(await legacy.json()).toMatchObject({ startDate: null, endDate: null });
    const invalid = await postStaffClass(request("/api/staff/classes", "POST", { ...body, startDate: "2000-01-02", endDate: "2000-01-01" }));
    expect(invalid.status).toBe(400);

    // Historic by design; class dates do not stop ordinary class booking.
    const dates = { startDate: "2000-01-02", endDate: "2000-01-03" };
    const created = await postStaffClass(request("/api/staff/classes", "POST", { ...body, ...dates }));
    expect(created.status).toBe(201);
    const result = await created.json();
    expect(result).toMatchObject({ ...dates, registrationDeadline: null });
    expect(result.sessions).toHaveLength(1);
    expect(new Date(result.sessions[0].startTime).getUTCFullYear()).toBeGreaterThan(2000);
    expect(await getClassById(result.id)).toMatchObject(dates);
    expect(await getPublicClassForJoin(result.id)).toMatchObject({ ...dates, registrationDeadline: null, isFull: false });
  });

  it("validates partial edits against stored dates, clears fields, and keeps existing sessions", async () => {
    const body = await fixture();
    const created = await postStaffClass(request("/api/staff/classes", "POST", {
      ...body, startDate: "2027-02-01", endDate: "2027-02-04",
    }));
    expect(created.status).toBe(201);
    const { id } = await created.json();
    const before = await prisma.session.findMany({
      where: { classId: id },
      select: { id: true, startTime: true, endTime: true },
    });
    const rejected = await changeDate(id, { startDate: "2027-02-05" });
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ errors: [{ field: "endDate" }] });

    const saved = await changeDate(id, { endDate: "2027-02-06" });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ startDate: "2027-02-01", endDate: "2027-02-06" });

    await expect(prisma.class.update({
      where: { id }, data: { startDate: new Date("2027-02-07") },
    })).rejects.toThrow("Class_date_order_check");

    // Force the stale read from two admin edits: the new end passes the route’s
    // initial check but is now older than the start another admin just saved.
    state.beforeUpdate = async (classId) => {
      state.beforeUpdate = null;
      await prisma.class.update({ where: { id: classId }, data: { startDate: new Date("2027-02-05") } });
    };
    const raced = await changeDate(id, { endDate: "2027-02-04" });
    expect(raced.status).toBe(400);
    expect(await raced.json()).toMatchObject({ errors: [{ field: "endDate" }] });
    expect(await getClassById(id)).toMatchObject({ startDate: "2027-02-05", endDate: "2027-02-06" });

    const cleared = await changeDate(id, { endDate: null });
    expect(cleared.status).toBe(200);
    expect(await getClassById(id)).toMatchObject({ startDate: "2027-02-05", endDate: null, registrationDeadline: null });
    expect(await prisma.session.findMany({
      where: { classId: id },
      select: { id: true, startTime: true, endTime: true },
    })).toEqual(before);
  });
});
