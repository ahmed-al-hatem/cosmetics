import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.home" });
  return { title: t("title") };
}

// placeholder — محتوى اللوحة وهيكلها (مع الخروج) بجلسة 8.1
export default async function AdminHomePage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.home");

  return (
    <main className="flex flex-wrap items-center justify-between gap-4 p-4">
      <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
      <SignOutButton />
    </main>
  );
}
