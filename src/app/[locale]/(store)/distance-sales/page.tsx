import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContentPage } from "@/features/content/components/content-page";
import { contentPageMetadata, loadLegalPage } from "@/features/content/server/page-data";
import { initLocale } from "@/i18n/locale";

// ● ISR: النص من content_pages (اللوحة ← /admin/pages). الحفظ بيجدّدها فوراً (revalidateLocalePath)
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const page = await loadLegalPage("distance-sales", locale);
  if (!page) notFound();
  return { locale, page };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page } = await load(params);
  return contentPageMetadata(locale, page);
}

export default async function DistanceSalesPage({ params }: Props) {
  const { locale, page } = await load(params);
  return <ContentPage locale={locale} page={page} />;
}
