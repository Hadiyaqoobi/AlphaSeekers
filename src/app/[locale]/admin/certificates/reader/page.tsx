import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getAccessControl } from "@/lib/security/permissions";
import { readerLabels } from "@/lib/certificates/reader-labels";
import { readerArtworkReady } from "@/lib/certificates/reader-artwork";
import { listReadersForStaff } from "@/lib/platform/reader-certificates";
import { ReaderPanel } from "@/components/certificates/reader-panel";
export const dynamic = "force-dynamic";
export default async function AdminReaderPage({ params:{locale} }:{params:{locale:string}}) {
  const access=await getAccessControl();
  if(!access)redirect(`/${locale}/login`);
  if(!access.isAdmin||access.mustChangePassword||!can(access,"classes.view"))redirect(`/${locale}/dashboard`);
  const canEdit=can(access,"classes.edit");
  const [certificates,artworkReady]=await Promise.all([listReadersForStaff(),canEdit?readerArtworkReady():false]);
  const t=readerLabels(locale);
  return <section className="space-y-4">
    <header className="hero-panel p-5 space-y-3">
      <Link href={`/${locale}/admin/certificates`} className="text-sm underline">{t("back")}</Link>
      <h1 className="text-3xl font-black">{t("title")}</h1>
      <p>{t("subtitle")}</p>
    </header>
    <ReaderPanel certificates={certificates} artworkReady={artworkReady} canEdit={canEdit} locale={locale}/>
  </section>;
}
