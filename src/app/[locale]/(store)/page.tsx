import type { Metadata } from "next";
import { HomePage } from "@/features/catalog/components/home-page";
import { homeMetadata, loadHomePage } from "@/features/catalog/server/home-page";
import { initLocale } from "@/i18n/locale";

// ISR — seo-page §1. والتحديث الفوري من الـ tags (`settings`، `catalog`، `exchange-rate`)
export const revalidate = 600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  return homeMetadata(locale);
}

export default async function Page({ params }: Props) {
  const locale = await initLocale(params);
  return <HomePage locale={locale} data={await loadHomePage(locale)} />;
}
