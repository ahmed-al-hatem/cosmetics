import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.login" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

// placeholder — هدف تحويل /admin بالـ proxy. الفورم (والتحقق من ?next= ضد open redirect) بجلسة الـ auth
export default async function LoginPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("auth.login");

  return (
    <main className="p-4">
      <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
    </main>
  );
}
