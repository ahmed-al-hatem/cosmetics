import type { Metadata } from "next";
import { LegalDocument } from "@/features/settings/components/legal-document";
import { legalMetadata, loadLegalPage } from "@/features/settings/server/legal-page";
import { initLocale } from "@/i18n/locale";

// static (●): النص من content/legal وقت الـ build — تعديله = deploy جديد
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  return legalMetadata(locale, await loadLegalPage("returns", locale));
}

export default async function ReturnsPage({ params }: Props) {
  const locale = await initLocale(params);
  return <LegalDocument locale={locale} page={await loadLegalPage("returns", locale)} />;
}
