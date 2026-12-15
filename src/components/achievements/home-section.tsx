import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function HomeAchievements({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "achievements" });

  // Indexed homepage: direct visitors to the standalone public gallery without
  // putting approved names, links, or user-entered copy on indexed pages.
  return (
    <section className="w-full bg-dark-100 py-14 sm:py-20" id="achievements" aria-labelledby="achievements-title">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 id="achievements-title" className="text-3xl font-bold text-ink-main">{t("title")}</h2>
            <p className="mt-2 text-ink-soft">{t("subtitle")}</p>
          </div>
          <Link href={`/${locale}/achievements`} className="btn-secondary">{t("browse")}</Link>
        </div>
      </div>
    </section>
  );
}
