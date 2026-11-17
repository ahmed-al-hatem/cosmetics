import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { ProductPage } from "@/features/catalog/components/product-page";
import { loadProductPage, productMetadata } from "@/features/catalog/server/product-page";
import { listProductSlugs } from "@/features/catalog/server/queries";
import { decodeSlugParam } from "@/features/catalog/slugs";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";

// ISR — seo-page §1. منتج جديد بعد الـ build بيتولّد عند أول زيارة (dynamicParams)
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!hasLocale(routing.locales, params.locale)) return [];
  return (await listProductSlugs(params.locale)).map((slug) => ({ slug }));
}

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { slug } = await params;
  // مش موجود أو مؤرشف ← 404 حقيقي. غير متوفر ← 200 مع OutOfStock
  const page = await loadProductPage(locale, decodeSlugParam(slug));
  if (!page) notFound();
  return { locale, ...page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, product } = await load(params);
  return productMetadata(locale, product);
}

/** صفحة المنتج: `/منتجات/<slug>` */
export default async function ProductRoute({ params }: Props) {
  const { locale, product, related, purchase } = await load(params);
  return <ProductPage locale={locale} product={product} related={related} purchase={purchase} />;
}
