import { getTranslations } from "next-intl/server";

import { formatDate } from "@/lib/format-date";

type Props = {
  startDate?: string | null;
  endDate?: string | null;
  locale: string;
  asDefinitionList?: boolean;
};

export async function ClassPeriodDates({ startDate, endDate, locale, asDefinitionList }: Props) {
  if (!startDate && !endDate) return null;

  const t = await getTranslations({ locale, namespace: "classPeriod" });
  const dates = [["startDate", startDate], ["endDate", endDate]] as const;

  return dates.map(([label, date]) => {
    if (!date) return null;
    // A civil date is not a scheduled instant. Fix the time zone so it renders
    // the selected day even if requested from a locale west of UTC.
    const value = <time dateTime={date}>{formatDate(date, locale, "UTC")}</time>;
    return asDefinitionList ? (
      <div dir={locale === "fa" ? "rtl" : "ltr"} className="flex flex-wrap gap-x-2 text-start" key={label}>
        <dt className="text-ink-faint">{t(label)}</dt>
        <dd className="font-semibold text-ink-soft">{value}</dd>
      </div>
    ) : (
      <p key={label}><span className="font-semibold text-ink-soft">{t(label)}:</span> {value}</p>
    );
  });
}
