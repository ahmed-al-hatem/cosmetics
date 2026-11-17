import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SearchPage } from "@/features/catalog/components/search-page";
import { SEARCH_QUERY_MAX } from "@/features/catalog/search";
import { searchProducts } from "@/features/catalog/server/search";
import { initLocale } from "@/i18n/locale";

/**
 * نتائج البحث: `/search?q=…` (ASCII بكل اللغات). dynamic (ƒ) لأن النتيجة حسب `q` —
 * صفحة وظيفية متل السلة، noindex (seo-page §1). الترتيب والصفحات بالرابط من المتصفح (nuqs).
 */

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function readQuery(searchParams: Props["searchParams"]): Promise<string> {
  const { q } = await searchParams;
  const value = Array.isArray(q) ? q[0] : q;
  return (value ?? "").slice(0, SEARCH_QUERY_MAX).trim();
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  await initLocale(params);
  const [t, query] = await Promise.all([getTranslations("search"), readQuery(searchParams)]);
  return {
    title: query ? t("metaTitle", { query: query.slice(0, 40) }) : t("title"),
    robots: { index: false, follow: true },
  };
}

export default async function SearchRoute({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const query = await readQuery(searchParams);
  const products = query ? await searchProducts(locale, query) : [];
  return <SearchPage locale={locale} query={query} products={products} />;
}
