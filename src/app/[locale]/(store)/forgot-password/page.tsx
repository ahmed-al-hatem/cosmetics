import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";
import { Link } from "@/i18n/navigation";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.forgot" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** ثابتة (●) — الفورم بيحكي مع /api/auth/* من المتصفح */
export default async function ForgotPasswordPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("auth.forgot");
  return (
    <AuthShell
      title={t("title")}
      intro={t("intro")}
      footer={
        <Link
          href="/login"
          className="inline-flex min-h-11 items-center px-1 font-bold text-link underline underline-offset-4 hover:text-link-hover"
        >
          {t("back")}
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
