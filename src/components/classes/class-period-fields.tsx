"use client";

import { useTranslations } from "next-intl";

type Props = {
  idPrefix: string;
  startDate: string;
  endDate: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
};

export function ClassPeriodFields({ idPrefix, startDate, endDate, onStartChange, onEndChange }: Props) {
  const t = useTranslations("classPeriod");
  const startId = idPrefix + "-start-date";
  const endId = idPrefix + "-end-date";
  const hintId = idPrefix + "-period-hint";

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-ink-main">{t("title")}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-ink-soft" htmlFor={startId}>{t("startDate")}</label>
          <input
            aria-describedby={hintId}
            className="field w-full min-w-0"
            id={startId}
            max={endDate || undefined}
            onChange={(event) => onStartChange(event.target.value)}
            type="date"
            value={startDate}
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-ink-soft" htmlFor={endId}>{t("endDate")}</label>
          <input
            aria-describedby={hintId}
            className="field w-full min-w-0"
            id={endId}
            min={startDate || undefined}
            onChange={(event) => onEndChange(event.target.value)}
            type="date"
            value={endDate}
          />
        </div>
      </div>
      <p className="text-xs text-ink-faint" id={hintId}>{t("hint")}</p>
    </fieldset>
  );
}
