import type { Metadata } from "next";
import { CatalogPage } from "@/features/catalog/components/catalog-page";
import { catalogMetadata, loadAllProductsPage } from "@/features/catalog/server/catalog-pages";
import { initLocale } from "@/i18n/locale";

// ISR — seo-page §1. الأدمن بيحدّثها فوراً بـ updateTag(tags.catalog)
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  return catalogMetadata(locale, await loadAllProductsPage(locale));
}

/** كل المنتجات — تبويب "التصنيفات" (`/منتجات`) */
export default async function AllProductsPage({ params }: Props) {
  const locale = await initLocale(params);
  const page = await loadAllProductsPage(locale);
  return <CatalogPage locale={locale} {...page} />;
}
