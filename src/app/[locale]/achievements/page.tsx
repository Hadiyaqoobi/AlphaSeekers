import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { AchievementCards } from "@/components/achievements/cards";
import { getPublicAchievements } from "@/lib/platform/public-data";

export const dynamic = "force-dynamic";

type Props = { params: { locale: string }; searchParams: { page?: string } };
const PAGE_SIZE = 12;

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations({ locale: params.locale, namespace: "achievements" });
  // Public discovery remains possible through site navigation without encouraging
  // search engines to index students' names or quote their projects in previews.
  return { title: t("title"), description: t("subtitle"), robots: { index: false, follow: false } };
}

export default async function AchievementsPage({ params: { locale }, searchParams }: Props) {
  const [t, entries] = await Promise.all([
    getTranslations({ locale, namespace: "achievements" }),
    getPublicAchievements(),
  ]);
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(searchParams.page ?? "", 10) || 1));
  const pageHref = (n: number) => `/${locale}/achievements?page=${n}`;
  return (
    <section className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 sm:py-12">
      <header className="hero-panel p-5 sm:p-7">
        <h1 className="text-3xl font-bold text-ink-main">{t("title")}</h1>
        <p className="mt-2 text-ink-soft">{t("recent")}</p>
      </header>
      <AchievementCards entries={entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)} locale={locale} />
      {pages > 1 ? (
        <nav className="flex flex-wrap gap-3" aria-label={t("title")}>
          {page > 1 ? <Link href={pageHref(page - 1)} className="btn-secondary">{t("previous")}</Link> : null}
          {page < pages ? <Link href={pageHref(page + 1)} className="btn-secondary">{t("next")}</Link> : null}
        </nav>
      ) : null}
    </section>
  );
}
