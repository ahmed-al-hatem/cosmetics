import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { CatalogPage } from "@/features/catalog/components/catalog-page";
import { catalogMetadata, loadCategoryPage } from "@/features/catalog/server/catalog-pages";
import { getCategoryTree } from "@/features/catalog/server/queries";
import { decodeSlugParam } from "@/features/catalog/slugs";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";

// ISR — seo-page §1. تصنيف جديد بعد الـ build بيتولّد عند أول زيارة (dynamicParams)
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; category: string }> };

export async function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!hasLocale(routing.locales, params.locale)) return [];
  const tree = await getCategoryTree(params.locale);
  return tree.map((c) => ({ category: c.slug }));
}

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { category } = await params;
  // غير موجود أو غير فعّال ← 404 حقيقي (ما في loading.tsx فوق هالصفحة)
  const page = await loadCategoryPage(locale, decodeSlugParam(category));
  if (!page) notFound();
  return { locale, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await load(params);
  return catalogMetadata(locale, page);
}

/** تصنيف مستوى أول: `/عناية-بالبشرة` — منتجاته ومنتجات أبنائه */
export default async function CategoryPage({ params }: Props) {
  const { locale, page } = await load(params);
  return <CatalogPage locale={locale} {...page} />;
}
