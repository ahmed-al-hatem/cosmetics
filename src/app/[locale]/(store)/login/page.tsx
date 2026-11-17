import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LoginForm } from "@/features/auth/components/login-form";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.login" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** هدف تحويل /admin (الـ proxy و requireAdminPage). ثابتة (●) — `?next=` بيقراه الفورم بالمتصفح */
export default async function LoginPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("auth.login");

  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-8 md:py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
        <p className="leading-relaxed text-muted-foreground">{t("intro")}</p>
      </div>
      <LoginForm />
    </main>
  );
}
