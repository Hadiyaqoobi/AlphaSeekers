import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";

import { AppreciationPanel } from "@/components/certificates/appreciation-panel";
import { loadAppreciationArtwork } from "@/lib/certificates/appreciation-artwork";
import { listAppreciationsForStaff } from "@/lib/platform/appreciation-certificates";
import { can, getAccessControl } from "@/lib/security/permissions";

export const dynamic = "force-dynamic";

export default async function AdminAppreciationPage({ params }: { params: { locale: string } }) {
  const { locale } = params;
  const access = await getAccessControl();
  if (!access) redirect(`/${locale}/login`);
  if (!access.isAdmin || access.mustChangePassword || !can(access, "classes.view")) redirect(`/${locale}/dashboard`);
  const canEdit = can(access, "classes.edit");
  const [t, certificates, artwork] = await Promise.all([
    getTranslations({ locale, namespace: "appreciation" }), listAppreciationsForStaff(),
    canEdit ? loadAppreciationArtwork() : null,
  ]);
  return (
    <section className="space-y-4">
      <header className="hero-panel space-y-2 p-5 sm:p-6">
        <Link className="text-sm font-semibold underline" href={`/${locale}/admin/certificates`}>{t("back")}</Link>
        <h1 className="text-3xl font-black text-ink-main">{t("title")}</h1>
        <p className="text-sm text-ink-soft">{t("subtitle")}</p>
      </header>
      <AppreciationPanel certificates={certificates} canEdit={canEdit} artworkReady={Boolean(artwork)} locale={locale} />
    </section>
  );
}
