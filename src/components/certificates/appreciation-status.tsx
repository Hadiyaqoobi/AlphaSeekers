import Link from "next/link";
import { getTranslations } from "next-intl/server";

import type { AppreciationVerification } from "@/lib/certificates/appreciation-verification";

export async function AppreciationStatus({ model, locale }: { model: AppreciationVerification; locale: string }) {
  const t = await getTranslations({ locale, namespace: "appreciation" });
  const details = [
    [t("code"), model.code],
    [t("recipient"), model.recipientName],
    [t("date"), model.awardDate],
  ];
  const revoked = Boolean(model.revokedAt);
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <section className={`rounded-2xl border bg-[#ffffff] p-6 text-slate-950 sm:p-8 ${revoked ? "border-red-700" : "border-emerald-700"}`}>
        <p className={`mb-2 font-bold ${revoked ? "text-red-800" : "text-emerald-800"}`}>{t("title")}</p>
        <h1 className="mb-4 text-3xl font-extrabold text-slate-950">{t(revoked ? "verificationCancelled" : "verified")}</h1>
        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          {details.map(([key, value]) => <div key={key}>
            <dt className="font-bold text-slate-700">{key}</dt>
            <dd className="break-words font-bold text-slate-950"><bdi>{value}</bdi></dd>
          </div>)}
        </dl>
      </section>
      <Link className="mt-8 inline-block text-neon-400 underline" href={`/${locale}`}>{t("home")}</Link>
    </main>
  );
}
