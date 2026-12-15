"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { achievementAccess } from "@/lib/platform/achievement-access";
import { achievementDraft, achievementPublication } from "@/lib/platform/achievement-fields";
import { prisma } from "@/lib/prisma";
import { getAccessControl } from "@/lib/security/permissions";

function staffPath(locale: string) {
  return `/${locale === "fa" ? "fa" : "en"}/staff/achievements`;
}

async function guard(locale: string, operation: "create" | "edit" | "publish") {
  const lang = locale === "fa" ? "fa" : "en";
  const access = await getAccessControl();
  if (!access) redirect(`/${lang}/login`);
  if (!achievementAccess(access)[operation]) redirect(`/${lang}/dashboard`);
}

const forms = ["title", "className", "teacherDisplayName", "studentDisplayName", "achievementDate", "driveUrl"] as const;

function parseDraft(data: FormData) {
  return achievementDraft.safeParse(Object.fromEntries(forms.map((key) => [key, data.get(key)])));
}

function version(data: FormData) {
  const id = data.get("id");
  const stamp = data.get("updatedAt");
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id) ||
      typeof stamp !== "string" || stamp.length !== 24) return null;
  const updatedAt = new Date(stamp);
  if (!Number.isFinite(updatedAt.getTime()) || updatedAt.toISOString() !== stamp) return null;
  return { id, updatedAt };
}

function redirectResult(locale: string, result: string, publicChanged = false): never {
  if (publicChanged) {
    // Clear the invoking browser's router cache in both locales. The central
    // Prisma extension already invalidates the (distinct) shared read cache.
    for (const lang of ["en", "fa"]) {
      revalidatePath(`/${lang}/achievements`);
    }
  }
  return redirect(`${staffPath(locale)}?result=${result}`);
}

export async function createAchievement(locale: string, data: FormData) {
  await guard(locale, "create");
  const input = parseDraft(data);
  if (!input.success) redirectResult(locale, "invalid");
  await prisma.achievement.create({ data: input.data });
  redirectResult(locale, "saved");
}

export async function updateAchievement(locale: string, data: FormData) {
  await guard(locale, "edit");
  const row = version(data);
  const input = parseDraft(data);
  if (!row || !input.success) redirectResult(locale, "invalid");

  // Public metadata can't be edited under an old consent confirmation. Staff
  // must unpublish first, then review and approve the new content before release.
  const updated = await prisma.achievement.updateMany({
    where: { ...row, publishedAt: null },
    data: input.data,
  });
  redirectResult(locale, updated.count === 1 ? "saved" : "stale");
}

export async function changeAchievementVisibility(locale: string, data: FormData) {
  await guard(locale, "publish");
  const row = version(data);
  const action = data.get("visibility");
  if (!row || (action !== "publish" && action !== "unpublish")) redirectResult(locale, "invalid");

  const publication = achievementPublication(action, data.get("consent") === "yes", new Date());
  if (!publication) redirectResult(locale, "needConsent");

  const updated = await prisma.achievement.updateMany({
    where: { ...row, publishedAt: action === "publish" ? null : { not: null } },
    data: publication,
  });
  redirectResult(locale, updated.count !== 1 ? "stale" : action === "publish" ? "published" : "unpublished", updated.count === 1);
}
