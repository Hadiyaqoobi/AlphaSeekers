import { prisma } from "@/lib/prisma";
import { validateBookPhoto } from "@/lib/platform/library-book-fields";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Referrer-Policy": "no-referrer",
};
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(params.id)) return new Response(null, { status: 404, headers });
  try {
    const row = await prisma.libraryCompletedBook.findFirst({
      where: { id: params.id, publishedAt: { not: null } },
      select: { photo: true, photoContentType: true },
    });
    if (row?.photo && row.photoContentType && validateBookPhoto(row.photo, row.photoContentType)) {
      return new Response(new Uint8Array(row.photo), {
        headers: { ...headers, "Content-Type": row.photoContentType },
      });
    }
  } catch {
    // Fail closed, including when the migration has not yet been applied.
  }
  return new Response(null, { status: 404, headers });
}
