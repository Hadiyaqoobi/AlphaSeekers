import { getTranslations } from "next-intl/server";

import { publishLibraryGuest, updateLibraryInvite, withdrawLibraryGuest } from "@/app/[locale]/library/community-actions";
import {
  LIBRARY_GUEST_DISCLOSURE_COUNT, type PublicLibraryGuest,
} from "@/lib/platform/library-community-fields";

const RESULTS = [
  "invalidGuest", "needConsent", "guestPublished", "guestWithdrawn", "guestNotFound",
  "invalidInvite", "inviteSaved", "inviteRemoved",
];

type Props = {
  locale: string;
  guests: PublicLibraryGuest[];
  hasInvite: boolean;
  canManage: boolean;
  result?: string;
};

export async function LibraryCommunity({ locale, guests, hasInvite, canManage, result }: Props) {
  if (!guests.length && !hasInvite && !canManage) return null;
  const t = await getTranslations({ locale, namespace: "library.community" });
  const guestCards = (entries: PublicLibraryGuest[]) => (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map((guest) => (
        <li className="panel flex min-w-0 flex-col gap-2 break-words p-4" key={guest.id}>
          <h3 className="font-semibold text-ink-main"><bdi>{guest.firstName} {guest.lastName}</bdi></h3>
          <p className="text-sm text-ink-soft">{t("bookDiscussed")}: <cite><bdi>{guest.bookTitle}</bdi></cite></p>
          {canManage ? (
            <form action={withdrawLibraryGuest.bind(null, locale)} className="mt-auto">
              <input type="hidden" name="id" value={guest.id} />
              <button type="submit" className="btn-secondary">{t("withdraw")}</button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="my-6 space-y-4" id="library-community" aria-labelledby="library-community-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="library-community-title" className="text-2xl font-bold text-ink-main">{t("title")}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t("description")}</p>
        </div>
        {hasInvite ? (
          // Do not prefetch: this destination authenticates and redirects directly to WhatsApp.
          <a className="btn-secondary" href="/api/library/whatsapp" target="_blank" rel="noopener noreferrer">
            {t("join")}
          </a>
        ) : null}
      </div>

      {canManage ? (
        <div className="panel space-y-3 p-4 sm:p-5">
          {result && RESULTS.includes(result) ? (
            <p role="status" className="text-sm font-semibold text-ink-main">{t(`result.${result}`)}</p>
          ) : null}
          <details>
            <summary className="cursor-pointer font-semibold text-ink-main">{t("manage")}</summary>
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <form action={publishLibraryGuest.bind(null, locale)} className="min-w-0 space-y-3">
                <h3 className="font-bold text-ink-main">{t("guestForm")}</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["firstName", "lastName", "bookTitle"] as const).map((field) => (
                    <label key={field} className={`min-w-0 space-y-1 text-sm ${field === "bookTitle" ? "sm:col-span-2" : ""}`}>
                      <span className="block font-medium text-ink-main">{t(field)}</span>
                      <input className="field w-full" dir="auto" name={field} required maxLength={field === "bookTitle" ? 200 : 80} />
                    </label>
                  ))}
                </div>
                <label className="flex items-start gap-2 text-sm text-ink-main">
                  <input type="checkbox" className="mt-1" name="confirmPublic" value="yes" required />
                  {t("guestConsent")}
                </label>
                <button className="btn-primary" type="submit">{t("addGuest")}</button>
              </form>

              <div className="min-w-0 space-y-3">
                <h3 className="font-bold text-ink-main">{t("inviteForm")}</h3>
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
              </div>
            </div>
          </details>
        </div>
      ) : null}

      {guestCards(guests.slice(0, LIBRARY_GUEST_DISCLOSURE_COUNT))}
      {guests.length > LIBRARY_GUEST_DISCLOSURE_COUNT ? (
        <details className="space-y-3">
          <summary className="cursor-pointer font-semibold text-ink-main">{t("earlierGuests")}</summary>
          {guestCards(guests.slice(LIBRARY_GUEST_DISCLOSURE_COUNT))}
        </details>
      ) : null}
    </section>
  );
}
