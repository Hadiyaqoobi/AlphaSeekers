import { getTranslations } from "next-intl/server";

import type { PublicAchievement } from "@/lib/platform/achievement-fields";

export async function AchievementCards({ entries, locale }: { entries: PublicAchievement[]; locale: string }) {
  const t = await getTranslations({ locale, namespace: "achievements" });
  if (entries.length === 0) return <p className="text-ink-soft">{t("empty")}</p>;

  const dateFmt = new Intl.DateTimeFormat(locale === "fa" ? "fa-AF" : "en", {
    dateStyle: "medium", timeZone: "UTC",
  });

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map((entry) => (
        <article id={`achievement-${entry.id}`} className="panel flex min-w-0 flex-col gap-3 p-5" key={entry.id}>
          <h3 className="break-words text-lg font-bold text-ink-main"><bdi>{entry.title}</bdi></h3>
          <dl className="space-y-2 text-sm text-ink-soft">
            {([
              ["className", entry.className],
              ["teacherDisplayName", entry.teacherDisplayName],
              ["studentDisplayName", entry.studentDisplayName],
            ] as const).map(([key, value]) => (
              <div className="min-w-0 break-words" key={key}>
                <dt className="inline font-semibold">{t(key)}: </dt>
                <dd className="inline"><bdi>{value}</bdi></dd>
              </div>
            ))}
            <div>
              <dt className="inline font-semibold">{t("achievementDate")}: </dt>
              <dd className="inline">
                <time dateTime={entry.achievementDate.toISOString().slice(0, 10)}>{dateFmt.format(entry.achievementDate)}</time>
              </dd>
            </div>
          </dl>
          <a
            className="btn-secondary mt-auto self-start"
            href={entry.driveUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("openDriveFor", { title: entry.title })}
          >
            {t("openDrive")}
          </a>
        </article>
      ))}
    </div>
  );
}
