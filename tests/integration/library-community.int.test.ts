import { afterAll, beforeEach, expect, it, describe } from "vitest";

import { getPublishedLibraryGuests } from "@/lib/platform/library-guests";
import { resetPublicCacheForTests } from "@/lib/platform/public-cache";
import { prisma } from "@/lib/prisma";

const suite = process.env.RUN_DB_TESTS === "1" ? describe : describe.skip;
const guest = { id: "library-community-test-fixture", firstName: "Synthetic", lastName: "Guest", bookTitle: "Synthetic Book" };

suite("Library guest publishing and visibility on Postgres", () => {
  const clean = () => prisma.libraryGuest.deleteMany({ where: { id: guest.id } });
  const list = async () => (await getPublishedLibraryGuests()).filter(({ id }) => id === guest.id);

  beforeEach(async () => {
    await clean();
    resetPublicCacheForTests();
  });
  afterAll(clean);

  it("publishes only explicitly published guests and never returns a warmed withdrawn guest", async () => {
    await prisma.libraryGuest.create({ data: guest });
    expect(await list()).toEqual([]);
    await prisma.libraryGuest.update({ where: { id: guest.id }, data: { publishedAt: new Date() } });
    expect(await list()).toEqual([guest]);
    await prisma.libraryGuest.update({ where: { id: guest.id }, data: { publishedAt: null } });
    expect(await list()).toEqual([]);
  });
});
