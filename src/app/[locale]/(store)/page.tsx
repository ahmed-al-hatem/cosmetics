import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "home" });
  return { title: t("title") };
}

// placeholder — المحتوى (مميز، الأكثر مبيعاً، التصنيفات) بجلسة الكتالوج
export default async function HomePage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("home");

  return (
    <main className="p-4">
      <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
    </main>
  );
}
