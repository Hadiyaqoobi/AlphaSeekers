import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  getAccessControl: vi.fn(), create: vi.fn(), updateMany: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: (pathname: string) => { throw new Error(pathname); } }));
vi.mock("next/cache", () => ({ revalidatePath: spies.revalidatePath }));
vi.mock("@/lib/prisma", () => ({ prisma: { achievement: { create: spies.create, updateMany: spies.updateMany } } }));
vi.mock("@/lib/security/permissions", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/security/permissions")>(),
  getAccessControl: spies.getAccessControl,
}));

import { achievementAccess } from "@/lib/platform/achievement-access";
import { type AccessControl } from "@/lib/security/permissions";
import { changeAchievementVisibility, createAchievement, updateAchievement } from "@/app/[locale]/staff/achievements/actions";

const stamp = "2026-12-08T01:23:45.678Z";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const draft = {
  title: "Synthetic project", className: "Synthetic class",
  teacherDisplayName: "Instructor alias", studentDisplayName: "Learner alias",
  achievementDate: "2026-12-08", driveUrl: "https://drive.google.com/file/d/example_file/view",
};
const version = { id: "synthetic-draft", updatedAt: stamp };

const account = (permissions: string[], extra: Partial<AccessControl> = {}): AccessControl => ({
  userId: "test-user", email: null, name: "Synthetic staff", role: "ADMIN", accessLevel: null,
  isSuper: false, isAdmin: true, unrestricted: false, deactivated: false,
  mustChangePassword: false, permissions: new Set(permissions), ...extra,
});
const editor = account(["content.view", "content.create", "content.edit"]);

beforeEach(() => {
  vi.resetAllMocks();
  spies.getAccessControl.mockResolvedValue(editor);
  spies.updateMany.mockResolvedValue({ count: 1 });
});

describe("Achievement server actions", () => {
  it("blocks signed-out forms before looking at or writing inputs", async () => {
    spies.getAccessControl.mockResolvedValueOnce(null);
    await expect(createAchievement("fa", form(draft))).rejects.toThrow("/fa/login");
    expect(spies.create).not.toHaveBeenCalled();
  });

  it("does not allow students with misleading content grants to manage achievements", async () => {
    spies.getAccessControl.mockResolvedValueOnce(account(["content.view", "content.create", "content.edit"], { isAdmin: false, role: "STUDENT" }));
    await expect(createAchievement("en", form(draft))).rejects.toThrow("/en/dashboard");
    expect(spies.create).not.toHaveBeenCalled();
  });

  it.each([
    ["view-only staff", account(["content.view"])],
    ["staff editor without view", account(["content.edit"])],
    ["staff moderator without view", account(["content.moderate"])],
    ["teacher with mislabeled content grants", account(["content.view", "content.edit"], { isAdmin: false, role: "TEACHER" })],
    ["deactivated staff", account(["content.view", "content.edit"], { deactivated: true })],
    ["staff with a temporary password", account(["content.view", "content.edit"], { mustChangePassword: true })],
  ])("hides and rejects publishing for %s", async (_, access) => {
    expect(achievementAccess(access).publish).toBe(false);
    spies.getAccessControl.mockResolvedValueOnce(access);
    await expect(changeAchievementVisibility("en", form({ ...version, visibility: "publish", consent: "yes" })))
      .rejects.toThrow("/en/dashboard");
    expect(spies.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ["staff editor", account(["content.view", "content.edit"])],
    ["staff moderator", account(["content.view", "content.moderate"])],
    ["unrestricted staff", account([], { unrestricted: true })],
  ])("permits publishing with explicit consent for %s", async (_, access) => {
    expect(achievementAccess(access).publish).toBe(true);
    spies.getAccessControl.mockResolvedValueOnce(access);
    await expect(changeAchievementVisibility("en", form({ ...version, visibility: "publish", consent: "yes" })))
      .rejects.toThrow("result=published");
    expect(spies.updateMany).toHaveBeenCalledTimes(1);
  });

  it("does not publish based on draft data or allow an arbitrary form status", async () => {
    await expect(createAchievement("en", form({ ...draft, consent: "yes", publishedAt: stamp })))
      .rejects.toThrow("result=saved");
    expect(spies.create).toHaveBeenCalledWith({ data: { ...draft, achievementDate: new Date("2026-12-08Z") } });
    await expect(changeAchievementVisibility("en", form({ ...version, visibility: "unpublish-any-record" })))
      .rejects.toThrow("result=invalid");
    expect(spies.updateMany).not.toHaveBeenCalled();
  });

  it("requires explicit consent for the saved revision", async () => {
    await expect(changeAchievementVisibility("en", form({ ...version, visibility: "publish" })))
      .rejects.toThrow("result=needConsent");
    expect(spies.updateMany).not.toHaveBeenCalled();
    spies.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(changeAchievementVisibility("en", form({ ...version, visibility: "publish", consent: "yes" })))
      .rejects.toThrow("result=stale");
    expect(spies.updateMany).toHaveBeenCalledWith({
      where: { id: version.id, updatedAt: new Date(stamp), publishedAt: null },
      data: { publishedAt: expect.any(Date), consentConfirmedAt: expect.any(Date) },
    });
    expect(spies.revalidatePath).not.toHaveBeenCalled();
  });

  it("can withdraw without consent and invalidates both gallery views", async () => {
    await expect(changeAchievementVisibility("fa", form({ ...version, visibility: "unpublish" })))
      .rejects.toThrow("/fa/staff/achievements?result=unpublished");
    expect(spies.updateMany).toHaveBeenCalledWith({
      where: { id: version.id, updatedAt: new Date(stamp), publishedAt: { not: null } },
      data: { publishedAt: null, consentConfirmedAt: null },
    });
    expect(spies.revalidatePath).toHaveBeenCalledWith("/fa/achievements");
    expect(spies.revalidatePath).toHaveBeenCalledWith("/en/achievements");
  });

  it("guards edits independently and never updates a published entry", async () => {
    await expect(updateAchievement("en", form({ ...draft, ...version }))).rejects.toThrow("result=saved");
    expect(spies.updateMany).toHaveBeenCalledWith({
      where: { id: version.id, updatedAt: new Date(stamp), publishedAt: null },
      data: { ...draft, achievementDate: new Date("2026-12-08Z") },
    });
  });
});
