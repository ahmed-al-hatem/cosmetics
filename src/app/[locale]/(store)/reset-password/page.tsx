import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.reset" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** ثابتة (●) — الفورم بيحكي مع /api/auth/* من المتصفح */
export default async function ResetPasswordPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("auth.reset");
  return (
    <AuthShell title={t("title")} intro={t("intro")}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
