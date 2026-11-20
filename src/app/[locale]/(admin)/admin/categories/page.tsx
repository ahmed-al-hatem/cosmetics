import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CatalogNav } from "@/components/admin/catalog-nav";
import { AdminCategories } from "@/features/catalog/components/admin-categories";
import { listAdminCategories } from "@/features/catalog/server/structure";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.categories" });
  return { title: t("title") };
}

/** التصنيفات — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminCategoriesRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.categories");
  const categories = await listAdminCategories();

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <CatalogNav current="categories" />
      <main>
        <AdminCategories categories={categories} />
      </main>
    </>
  );
}
