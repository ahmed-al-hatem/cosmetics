import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { CatalogPage } from "@/features/catalog/components/catalog-page";
import { catalogMetadata, loadBrandPage } from "@/features/catalog/server/catalog-pages";
import { listSitemapBrands } from "@/features/catalog/server/queries";
import { decodeSlugParam } from "@/features/catalog/slugs";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";

// ISR — seo-page §1. ماركة جديدة بعد الـ build بتتولّد عند أول زيارة (dynamicParams)
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!hasLocale(routing.locales, params.locale)) return [];
  return (await listSitemapBrands(params.locale)).map(({ slug }) => ({ slug }));
}

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { slug } = await params;
  // ماركة مش موجودة ← 404 حقيقي. بدون منتجات ← 200 فاضية + noindex
  const page = await loadBrandPage(locale, decodeSlugParam(slug));
  if (!page) notFound();
  return { locale, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await load(params);
  return catalogMetadata(locale, page);
}

/** صفحة الماركة: `/ماركات/la-roche-posay` */
export default async function BrandPage({ params }: Props) {
  const { locale, page } = await load(params);
  return <CatalogPage locale={locale} {...page} />;
}
