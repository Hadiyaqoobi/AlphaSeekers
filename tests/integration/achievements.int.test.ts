import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { getPublicAchievements } from "@/lib/platform/public-data";
import { resetPublicCacheForTests } from "@/lib/platform/public-cache";
import { prisma } from "@/lib/prisma";

const tag = "test-achievement-synthetic";
const input = {
  title: "Synthetic achievement",
  className: "Synthetic class",
  teacherDisplayName: "Approved instructor alias",
  studentDisplayName: "Approved student alias",
  achievementDate: new Date("2028-02-29T00:00:00Z"),
  driveUrl: "https://drive.google.com/file/d/synthetic_file/view",
};

const shouldRun = process.env.RUN_DB_TESTS === "1";
const suite = shouldRun ? describe : describe.skip;
suite("Achievement publication against Postgres", () => {
  const cleanup = () => prisma.achievement.deleteMany({ where: { id: { startsWith: tag } } });
  const testRows = async () => (await getPublicAchievements()).filter(({ id }) => id.startsWith(tag));

  beforeEach(async () => {
    await cleanup();
    resetPublicCacheForTests();
  });
  afterAll(async () => {
    await cleanup();
    resetPublicCacheForTests();
  });

  it("exposes only a reviewed public entry and removes it on unpublish", async () => {
    expect(await testRows()).toEqual([]);
    const id = `${tag}-publication`;
    const row = await prisma.achievement.create({ data: { id, ...input } });
    expect(row.publishedAt).toBeNull();
    expect(await testRows()).toEqual([]);

    const now = new Date();
    await prisma.achievement.update({ where: { id }, data: { publishedAt: now, consentConfirmedAt: now } });
    expect(await testRows()).toEqual([{ id, ...input }]);

    await prisma.achievement.update({ where: { id }, data: { publishedAt: null, consentConfirmedAt: null } });
    expect(await testRows()).toEqual([]);
  });

  it("rejects a write that tries to make an entry public without confirmation", async () => {
    await expect(prisma.achievement.create({
      data: { ...input, id: `${tag}-unapproved`, publishedAt: new Date() },
    })).rejects.toThrow();
    expect(await testRows()).toEqual([]);
  });
});
