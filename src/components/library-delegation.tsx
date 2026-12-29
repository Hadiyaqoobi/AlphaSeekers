import { getTranslations } from "next-intl/server";
import { manageLibraryDelegation } from "@/app/[locale]/library/delegation-actions";
import { listLibraryManagers } from "@/lib/platform/library-delegation";

const results = ["granted", "revoked", "unchanged", "forbidden", "ineligible", "invalid", "failed"];
export async function LibraryDelegation({ locale, result }: { locale: string; result?: string }) {
  // This list is guarded on the server even if a caller renders this component
  // incorrectly. It is never part of the public Library data cache.
  const managers = await listLibraryManagers();
  if (managers === null) return null;
  const t = await getTranslations({ locale, namespace: "library.delegation" });

  return (
    <section id="library-delegation" aria-labelledby="library-delegation-title" className="my-8 panel p-5 space-y-4">
      <h2 className="font-bold text-lg" id="library-delegation-title">{t("title")}</h2>
      <p className="text-sm text-ink-soft">{t("scope")}</p>
      {result && results.includes(result) ? <p role="status" className="text-sm font-semibold">{t(`result.${result}`)}</p> : null}
      <form action={manageLibraryDelegation.bind(null,locale)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span>{t("email")}</span>
            <input className="field w-full" name="email" type="email" required dir="ltr" maxLength={254} autoComplete="off" />
          </label>
          <label className="block space-y-1"><span>{t("confirmEmail")}</span>
            <input className="field w-full" name="confirmation" type="email" required dir="ltr" maxLength={254} autoComplete="off" />
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input name="confirmed" value="yes" type="checkbox" required className="mt-1" />{t("confirmation")}
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" type="submit" name="intent" value="grant">{t("grant")}</button>
          <button className="btn-secondary" type="submit" name="intent" value="revoke">{t("revoke")}</button>
        </div>
      </form>
      <h3 className="font-semibold">{t("currentManagers")}</h3>
      {managers.length === 0 ? <p className="text-sm text-ink-soft">{t("none")}</p> : (
        <ul className="space-y-2">
          {managers.map(({ userId,user }) => (
            <li key={userId} className="border-t border-white/10 pt-2 text-sm break-words">
              <bdi>{user.name}</bdi> · <bdi>{user.email}</bdi>
              <span className="block text-ink-soft">{t(user.role !== "ADMIN" && user.approvedAt && !user.deactivatedAt && !user.mustChangePassword ? "active" : "inactive")}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
