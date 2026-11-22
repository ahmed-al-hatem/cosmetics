import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { ContentPage } from "@/features/content/components/content-page";
import { contentPageMetadata, loadContentPage } from "@/features/content/server/page-data";
import { listPublishedPages } from "@/features/content/server/pages";
import { decodeSlugParam } from "@/features/catalog/slugs";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";

// ● ISR — صفحات المالك (`/صفحات/<slug>`). صفحة جديدة بعد الـ build بتتولّد عند أول زيارة
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateStaticParams({ params }: { params: { locale: string } }) {
  if (!hasLocale(routing.locales, params.locale)) return [];
  return (await listPublishedPages(params.locale))
    .filter((p) => !p.isLegal)
    .map(({ slug }) => ({ slug }));
}

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { slug } = await params;
  // مسودة أو موقوفة أو صفحة نظام (مسارها ثابت) ← 404 حقيقي
  const page = await loadContentPage(decodeSlugParam(slug), locale, "custom");
  if (!page) notFound();
  return { locale, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await load(params);
  return contentPageMetadata(locale, page);
}

export default async function CustomContentPage({ params }: Props) {
  const { locale, page } = await load(params);
  return <ContentPage locale={locale} page={page} />;
}
