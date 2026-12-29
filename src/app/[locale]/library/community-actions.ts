"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getLibraryManagementAccess } from "@/lib/platform/library-delegation-access";
import { libraryGuestInput, normaliseLibraryWhatsappInvite } from "@/lib/platform/library-community-fields";
import { LIBRARY_INVITE_ID } from "@/lib/platform/library-private-invite";
import { prisma } from "@/lib/prisma";
import { getAccessControl } from "@/lib/security/permissions";

const page = (locale: string) => `/${locale === "fa" ? "fa" : "en"}/library`;

async function guard(locale: string) {
  const language = locale === "fa" ? "fa" : "en";
  const access = await getAccessControl();
  if (!access) redirect(`/${language}/login`);
  if (!(await getLibraryManagementAccess())) redirect(page(locale));
}

function finish(locale: string, result: string, changed = false): never {
  if (changed) {
    revalidatePath("/en/library");
    revalidatePath("/fa/library");
  }
  return redirect(`${page(locale)}?communityResult=${result}#${result.startsWith("invite") || result === "invalidInvite" ? "library-book-club" : "library-community"}`);
}

export async function publishLibraryGuest(locale: string, data: FormData) {
  await guard(locale);
  const input = libraryGuestInput.safeParse({
    firstName: data.get("firstName"), lastName: data.get("lastName"), bookTitle: data.get("bookTitle"),
  });
  if (!input.success) finish(locale, "invalidGuest");
  if (data.get("confirmPublic") !== "yes") finish(locale, "needConsent");
  await prisma.libraryGuest.create({ data: { ...input.data, publishedAt: new Date() } });
  finish(locale, "guestPublished", true);
}

export async function withdrawLibraryGuest(locale: string, data: FormData) {
  await guard(locale);
  const id = data.get("id");
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) finish(locale, "invalidGuest");
  const result = await prisma.libraryGuest.updateMany({ where: { id, publishedAt: { not: null } }, data: { publishedAt: null } });
  finish(locale, result.count ? "guestWithdrawn" : "guestNotFound", result.count > 0);
}

export async function updateLibraryInvite(locale: string, data: FormData) {
  await guard(locale);
  const intent = data.get("intent");
  if (intent === "remove") {
    const result = await prisma.libraryPrivateInvite.deleteMany({ where: { id: LIBRARY_INVITE_ID } });
    finish(locale, "inviteRemoved", result.count > 0);
  }
  if (intent !== "save") finish(locale, "invalidInvite");

  const raw = data.get("invite");
  const url = typeof raw === "string" ? normaliseLibraryWhatsappInvite(raw) : null;
  if (!url) finish(locale, "invalidInvite");
  await prisma.libraryPrivateInvite.upsert({ where: { id: LIBRARY_INVITE_ID }, create: { id: LIBRARY_INVITE_ID, url }, update: { url } });
  finish(locale, "inviteSaved", true);
}
