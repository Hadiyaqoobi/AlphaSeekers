import "server-only";
import { prisma } from "@/lib/prisma";
import { readThroughPublicCache } from "@/lib/platform/public-cache";

const cardSelect = {
  id: true, readingMonth: true, bookTitle: true, completionDate: true,
  guestFirstName: true, guestLastName: true, guestProfession: true,
  recordingUrl: true, photoContentType: true, publishedAt: true,
} as const;
const orderBy = [{ completionDate: "desc" as const }, { id: "desc" as const }];

export async function getPublishedCompletedBooks() {
  try {
    return await readThroughPublicCache("library-guests", "completed-books", () =>
      prisma.libraryCompletedBook.findMany({
        where: { publishedAt: { not: null } }, select: cardSelect, orderBy,
      }), { failClosed: true, maxTtlMs: 5 * 60_000 });
  } catch {
    return [];
  }
}

// Only the permission-gated caller can use this un-cached management projection.
export async function getManagedCompletedBooks() {
  return prisma.libraryCompletedBook.findMany({ select: cardSelect, orderBy });
}
export type CompletedBookCard = Awaited<ReturnType<typeof getPublishedCompletedBooks>>[number];
