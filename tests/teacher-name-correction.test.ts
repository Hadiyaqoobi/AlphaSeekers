import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  find: vi.fn(), update: vi.fn(), audit: vi.fn(), transaction: vi.fn(), require: vi.fn(), invalidate: vi.fn(),
}));
vi.mock("@/lib/platform/public-cache", () => ({ invalidatePublicCache: state.invalidate }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: state.transaction } }));
vi.mock("@/lib/security/permissions", () => ({
  AccessError: class extends Error { constructor(public status: number, message: string) { super(message); } },
  requirePermission: state.require,
}));
vi.mock("@/lib/security/rate-limit", () => ({ getClientIp: () => "127.0.0.1" }));

import { PATCH } from "@/app/api/admin/classes/[id]/teacher-name/route";
import { AccessError } from "@/lib/security/permissions";

const call = (body: unknown) => PATCH(new NextRequest("http://localhost/api/admin/classes/test/teacher-name", {
  method: "PATCH", body: JSON.stringify(body),
}), { params: { id: "test" } });

describe("teacher name correction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    state.require.mockResolvedValue({ userId: "editor", email: "editor@example.invalid" });
    state.find.mockResolvedValue({ name: "QA_PERSON_201" });
    state.update.mockResolvedValue({ count: 1 });
    state.audit.mockResolvedValue({});
    state.transaction.mockImplementation(async (fn) => fn({
      user: { findFirst: state.find, updateMany: state.update }, auditLog: { create: state.audit },
    }));
  });
  it("only permits class editors and rejects invalid or extra mutation fields before write", async () => {
    state.require.mockRejectedValueOnce(new AccessError(403, "Forbidden"));
    expect((await call({ teacherId: "teacher", name: "QA_PERSON_202" })).status).toBe(403);
    expect(state.require).toHaveBeenCalledWith("classes.edit");
    for (const body of [
      { teacherId: "teacher", name: "" }, { teacherId: "teacher", name: "a\nb" },
      { teacherId: "teacher", name: "QA_PERSON_202", role: "ADMIN" },
      { teacherId: "teacher", name: "QA_PERSON_202", email: "other@example.invalid" },
    ]) expect((await call(body)).status).toBe(400);
    expect(state.transaction).not.toHaveBeenCalled();
  });
  it("changes only the existing assigned teacher name with an audit in the same transaction", async () => {
    expect((await call({ teacherId: "teacher", name: "  ژژژ ژژژژژ  " })).status).toBe(200);
    expect(state.update).toHaveBeenCalledWith({
      where: { id: "teacher", role: "TEACHER", name: "QA_PERSON_201", teachingClasses: { some: { id: "test" } } },
      data: { name: "ژژژ ژژژژژ" },
    });
    expect(state.invalidate).toHaveBeenCalledWith("landing");
    expect(state.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
      actorId: "editor", action: "teacher.name.correct", targetId: "teacher",
      details: JSON.stringify({ classId: "test", previousName: "QA_PERSON_201", name: "ژژژ ژژژژژ" }),
    }) });
  });
  it("refuses a stale or unrelated teacher assignment and a competing update", async () => {
    state.find.mockResolvedValueOnce(null);
    expect((await call({ teacherId: "teacher", name: "QA_PERSON_202" })).status).toBe(409);
    expect(state.update).not.toHaveBeenCalled();
    state.update.mockResolvedValueOnce({ count: 0 });
    expect((await call({ teacherId: "teacher", name: "QA_PERSON_202" })).status).toBe(409);
    expect(state.audit).not.toHaveBeenCalled();
  });
  it("does not write or log an unchanged name", async () => {
    expect((await call({ teacherId: "teacher", name: "QA_PERSON_201" })).status).toBe(200);
    expect(state.update).not.toHaveBeenCalled();
    expect(state.audit).not.toHaveBeenCalled();
    expect(state.invalidate).not.toHaveBeenCalled();
  });
});
