import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminImportPage } from "@/features/catalog/components/admin-import-page";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.import" });
  return { title: t("title") };
}

/** استيراد المنتجات من Excel (canvas `A-Import`) — الحماية بالـ layout، والـ actions بيتحققوا لحالهم */
export default async function AdminImportRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.import");
  return (
    <>
      <AdminPageHeader title={t("title")} backHref="/admin/products" />
      <main>
        <AdminImportPage />
      </main>
    </>
  );
}
