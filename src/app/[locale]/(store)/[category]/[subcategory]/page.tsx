import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { CatalogPage } from "@/features/catalog/components/catalog-page";
import { catalogMetadata, loadCategoryPage } from "@/features/catalog/server/catalog-pages";
import { getCategoryTree } from "@/features/catalog/server/queries";
import { decodeSlugParam } from "@/features/catalog/slugs";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";

export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; category: string; subcategory: string }> };

// `generateStaticParams` تبع `[category]` بالـ page (مش layout)، فما بيوصل هون — منرجّع الاتنين
export async function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!hasLocale(routing.locales, params.locale)) return [];
  const tree = await getCategoryTree(params.locale);
  return tree.flatMap((parent) =>
    parent.children.map((c) => ({ category: parent.slug, subcategory: c.slug })),
  );
}

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { category, subcategory } = await params;
  // الفرعي لازم يكون تحت هالأب بالذات، وكلاهما فعّال
  const page = await loadCategoryPage(
    locale,
    decodeSlugParam(category),
    decodeSlugParam(subcategory),
  );
  if (!page) notFound();
  return { locale, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await load(params);
  return catalogMetadata(locale, page);
}

/** تصنيف فرعي: `/عناية-بالبشرة/سيروم` */
export default async function SubcategoryPage({ params }: Props) {
  const { locale, page } = await load(params);
  return <CatalogPage locale={locale} {...page} />;
}
