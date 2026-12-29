import { prisma } from "@/lib/prisma";
import { readThroughPublicCache } from "@/lib/platform/public-cache";

export async function getPublishedLibraryGuests() {
  try {
    return await readThroughPublicCache("library-guests", "recent", () => prisma.libraryGuest.findMany({
      where: { publishedAt: { not: null } },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 60,
      select: { id: true, firstName: true, lastName: true, bookTitle: true },
    }), { failClosed: true, maxTtlMs: 5 * 60_000 });
  } catch {
    // Community content is supplementary, so an unavailable table may never
    // prevent the existing public Library and its downloads from rendering.
    return [];
  }
}
