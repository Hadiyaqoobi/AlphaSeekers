import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { achievementAccess } from "@/lib/platform/achievement-access";
import { type PublicAchievement } from "@/lib/platform/achievement-fields";
import { prisma } from "@/lib/prisma";
import { getAccessControl } from "@/lib/security/permissions";
import { changeAchievementVisibility, createAchievement, updateAchievement } from "./actions";

export const dynamic = "force-dynamic";

type Props = { params: { locale: string }; searchParams: { page?: string; result?: string } };
type Translate = Awaited<ReturnType<typeof getTranslations>>;
const PAGE_SIZE = 20;
const RESULTS = ["saved", "published", "unpublished", "invalid", "stale", "needConsent"];

function DraftFields({ t, draft }: { t: Translate; draft?: PublicAchievement }) {
  const fields = [
    { name: "title", value: draft?.title, maxLength: 140 },
    { name: "className", value: draft?.className, maxLength: 120 },
    { name: "teacherDisplayName", value: draft?.teacherDisplayName, maxLength: 120 },
    { name: "studentDisplayName", value: draft?.studentDisplayName, maxLength: 120 },
    { name: "achievementDate", value: draft?.achievementDate.toISOString().slice(0, 10), type: "date" },
    { name: "driveUrl", value: draft?.driveUrl, maxLength: 1024, type: "url" },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(({ name, value, maxLength, type }) => (
        <label key={name} className="min-w-0 space-y-1 text-sm text-ink-main">
          <span className="block font-semibold">{t(name === "title" ? "entryTitle" : name)}</span>
          <input
            className="field w-full"
            dir={type === "url" || type === "date" ? "ltr" : "auto"}
            name={name}
            type={type ?? "text"}
            required
            defaultValue={value}
            maxLength={maxLength}
          />
          {name === "driveUrl" ? <span className="block text-ink-soft">{t("driveHelp")}</span> : null}
        </label>
      ))}
    </div>
  );
}

function VersionFields({ row }: { row: { id: string; updatedAt: Date } }) {
  return (
    <>
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="updatedAt" value={row.updatedAt.toISOString()} />
    </>
  );
}

export default async function StaffAchievements({ params: { locale }, searchParams }: Props) {
  const access = await getAccessControl();
  if (!access) redirect(`/${locale}/login`);
  const { view, create: canCreate, edit: canEdit, publish: canPublish } = achievementAccess(access);
  if (!view) redirect(`/${locale}/dashboard`);

  const t = await getTranslations({ locale, namespace: "achievements" });
  const count = await prisma.achievement.count();
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(searchParams.page ?? "", 10) || 1));
  const items = await prisma.achievement.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
  });
  const pageHref = (n: number) => `/${locale}/staff/achievements?page=${n}`;
  const result = typeof searchParams.result === "string" && RESULTS.includes(searchParams.result) ? searchParams.result : null;

  return (
    <section className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header className="hero-panel p-5">
        <h1 className="text-3xl font-bold text-ink-main">{t("manage")}</h1>
        <p className="mt-2 text-ink-soft">{t("manageHelp")}</p>
        <Link className="btn-secondary mt-3" href={`/${locale}/achievements`}>{t("browse")}</Link>
      </header>
      {result ? <div role="status" className="panel p-4 text-ink-main">{t(`result.${result}`)}</div> : null}

      {canCreate ? (
        <form action={createAchievement.bind(null, locale)} className="panel space-y-4 p-5">
          <h2 className="text-xl font-bold text-ink-main">{t("newDraft")}</h2>
          <DraftFields t={t} />
          <button className="btn-primary" type="submit">{t("saveDraft")}</button>
        </form>
      ) : null}

      <h2 className="text-xl font-bold text-ink-main">{t("entries")}</h2>
      {items.length === 0 ? <p className="text-ink-soft">{t("noEntries")}</p> : null}
      {items.map((item) => (
        <article key={item.id} className="panel min-w-0 space-y-3 p-5">
          <div>
            <h3 className="break-words font-bold text-ink-main"><bdi>{item.title}</bdi></h3>
            <p className="text-sm text-ink-soft">{t(item.publishedAt ? "published" : "draft")}</p>
          </div>
          <dl className="grid gap-2 text-sm text-ink-main sm:grid-cols-2">
            {(["className", "teacherDisplayName", "studentDisplayName", "achievementDate", "driveUrl"] as const).map((key) => (
              <div className="min-w-0 break-words" key={key}>
                <dt className="font-semibold">{t(key)}</dt>
                <dd><bdi>{key === "achievementDate" ? item.achievementDate.toISOString().slice(0, 10) : item[key]}</bdi></dd>
              </div>
            ))}
          </dl>
          {canEdit && !item.publishedAt ? (
            <details>
              <summary className="cursor-pointer text-ink-main">{t("editDraft")}</summary>
              <form action={updateAchievement.bind(null, locale)} className="mt-3 space-y-3">
                <VersionFields row={item} />
                <DraftFields t={t} draft={item} />
                <button className="btn-secondary" type="submit">{t("saveDraft")}</button>
              </form>
            </details>
          ) : null}
          {canPublish ? (
            <form action={changeAchievementVisibility.bind(null, locale)} className="space-y-2">
              <VersionFields row={item} />
              {item.publishedAt ? (
                <p className="text-sm text-ink-soft">{t("unpublishHelp")}</p>
              ) : (
                <label className="flex items-start gap-2 text-sm text-ink-main">
                  <input className="mt-1" type="checkbox" name="consent" value="yes" required />
                  {t("consent")}
                </label>
              )}
              <button type="submit" name="visibility" value={item.publishedAt ? "unpublish" : "publish"} className="btn-secondary">
                {t(item.publishedAt ? "unpublish" : "publish")}
              </button>
            </form>
          ) : null}
        </article>
      ))}
      {pages > 1 ? (
        <nav className="flex flex-wrap gap-3" aria-label={t("entries")}>
          {page > 1 ? <Link href={pageHref(page - 1)} className="btn-secondary">{t("previous")}</Link> : null}
          {page < pages ? <Link href={pageHref(page + 1)} className="btn-secondary">{t("next")}</Link> : null}
        </nav>
      ) : null}
    </section>
  );
}
