import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CatalogNav } from "@/components/admin/catalog-nav";
import { AdminBrands } from "@/features/catalog/components/admin-brands";
import { listAdminBrands } from "@/features/catalog/server/structure";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.brands" });
  return { title: t("title") };
}

/** الماركات — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminBrandsRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.brands");
  const brands = await listAdminBrands();

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <CatalogNav current="brands" />
      <main>
        <AdminBrands brands={brands} />
      </main>
    </>
  );
}
