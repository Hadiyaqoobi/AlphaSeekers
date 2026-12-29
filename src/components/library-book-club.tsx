import React from "react";
import { getTranslations } from "next-intl/server";
import { updateLibraryInvite } from "@/app/[locale]/library/community-actions";

type Props = { locale: string; hasInvite: boolean; canManage: boolean; result?: string };

export async function LibraryBookClub({ locale, hasInvite, canManage, result }: Props) {
  if (!hasInvite && !canManage) return null;
  const t = await getTranslations({ locale, namespace: "library.community" });
  return (
    <section className="panel mt-8 space-y-4 p-5 sm:p-6" id="library-book-club" aria-labelledby="library-book-club-title">
      <h2 id="library-book-club-title" className="text-2xl font-bold text-ink-main">{t("join")}</h2>
      {hasInvite ? (
        // Use the authenticated redirect; never put the private invite URL in the page.
        <a className="btn-primary" href="/api/library/whatsapp" target="_blank" rel="noopener noreferrer">
          {t("joinButton")}
        </a>
      ) : null}
      {canManage ? (
        <details className="space-y-3" open={["invalidInvite", "inviteSaved", "inviteRemoved"].includes(result ?? "") || undefined}>
          <summary className="cursor-pointer font-semibold text-ink-main">{t("inviteForm")}</summary>
          {result && ["invalidInvite", "inviteSaved", "inviteRemoved"].includes(result) ? (
            <p role="status" className="text-sm font-semibold text-ink-main">{t(`result.${result}`)}</p>
          ) : null}
          <p className="text-sm text-ink-soft">{t(hasInvite ? "inviteSet" : "inviteNotSet")}</p>
          <form action={updateLibraryInvite.bind(null, locale)} className="space-y-3">
            <label className="block space-y-1 text-sm">
              <span className="block font-medium text-ink-main">{t("inviteLabel")}</span>
              <input type="url" className="field w-full" name="invite" dir="ltr" required maxLength={512} autoComplete="off" />
            </label>
            <button className="btn-primary" type="submit" name="intent" value="save">{t(hasInvite ? "replaceInvite" : "saveInvite")}</button>
          </form>
          {hasInvite ? (
            <form action={updateLibraryInvite.bind(null, locale)}>
              <button className="btn-secondary" type="submit" name="intent" value="remove">{t("removeInvite")}</button>
              <p className="mt-2 text-sm text-ink-soft">{t("removeHelp")}</p>
            </form>
          ) : null}
        </details>
      ) : null}
    </section>
  );
}
