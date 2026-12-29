"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getLibraryManagementAccess } from "@/lib/platform/library-delegation-access";
import { completedBookInput, MAX_BOOK_PHOTO_BYTES } from "@/lib/platform/library-book-fields";
import { sanitiseBookPhoto } from "@/lib/platform/library-book-photo";
import { prisma } from "@/lib/prisma";
import { getAccessControl } from "@/lib/security/permissions";

const page = (locale: string) => `/${locale === "fa" ? "fa" : "en"}/library`;
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
async function guard(locale: string) {
  const access = await getAccessControl();
  if (!access) redirect(`/${locale === "fa" ? "fa" : "en"}/login`);
  if (!(await getLibraryManagementAccess())) redirect(page(locale));
}
function finish(locale: string, result: string, changed = false): never {
  if (changed) {
    revalidatePath("/en/library");
    revalidatePath("/fa/library");
  }
  return redirect(`${page(locale)}?bookResult=${result}#completed-books`);
}

export async function saveCompletedBook(locale: string, form: FormData) {
  await guard(locale);
  const id = form.get("id");
  if (id !== null && (typeof id !== "string" || !idPattern.test(id))) finish(locale, "invalidBook");
  const input = completedBookInput.safeParse({
    readingMonth: form.get("readingMonth"), bookTitle: form.get("bookTitle"),
    completionDate: form.get("completionDate"), guestFirstName: form.get("guestFirstName"),
    guestLastName: form.get("guestLastName"), guestProfession: form.get("guestProfession"),
    recordingUrl: form.get("recordingUrl") ?? "",
  });
  if (!input.success || input.data.completionDate.toISOString().slice(0,10) > new Date().toISOString().slice(0,10)) finish(locale, "invalidBook");
  if (form.get("confirmPublic") !== "yes") finish(locale, "needConsent");
  const upload = form.get("photo");
  const remove = form.get("removePhoto") === "yes";
  let photoUpdate: { photo?: Uint8Array<ArrayBuffer> | null; photoContentType?: string | null } =
    remove ? { photo: null, photoContentType: null } : {};
  if (upload !== null && typeof upload !== "string" && upload.size) {
    if (remove || upload.size > MAX_BOOK_PHOTO_BYTES) finish(locale, "invalidPhoto");
    const bytes = new Uint8Array(await upload.arrayBuffer());
    const clean = sanitiseBookPhoto(bytes, upload.type);
    if (!clean) finish(locale, "invalidPhoto");
    photoUpdate = { photo: clean, photoContentType: "image/png" };
  } else if (typeof upload === "string" && upload) finish(locale, "invalidPhoto");
  const data = { ...input.data, ...photoUpdate, publishedAt: new Date() };
  try {
    if (id) {
      const updated = await prisma.libraryCompletedBook.updateMany({ where: { id }, data });
      if (!updated.count) finish(locale, "bookNotFound");
    } else {
      await prisma.libraryCompletedBook.create({ data });
    }
  } catch (err) {
    if ((err as { code?: unknown })?.code === "P2002") finish(locale, "monthExists");
    throw err;
  }
  finish(locale, "bookSaved", true);
}

export async function withdrawCompletedBook(locale: string, form: FormData) {
  await guard(locale);
  const id = form.get("id");
  if (typeof id !== "string" || !idPattern.test(id)) finish(locale, "invalidBook");
  const result = await prisma.libraryCompletedBook.updateMany({
    where: { id, publishedAt: { not: null } }, data: { publishedAt: null },
  });
  finish(locale, result.count ? "bookWithdrawn" : "bookNotFound", result.count > 0);
}
