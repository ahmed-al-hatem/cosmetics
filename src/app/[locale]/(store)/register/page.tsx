import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthFooterLine, AuthShell } from "@/features/auth/components/auth-shell";
import { RegisterForm } from "@/features/auth/components/register-form";
import { KeepNextLink } from "@/features/auth/components/keep-next-link";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "auth.register" });
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/** ثابتة (●) — الفورم بيحكي مع /api/auth/* من المتصفح */
export default async function RegisterPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("auth.register");
  return (
    <AuthShell
      title={t("title")}
      intro={t("intro")}
      footer={
        <AuthFooterLine>
          {t("haveAccount")}
          <KeepNextLink
            href="/login"
            className="inline-flex min-h-11 items-center px-1 font-bold text-link underline underline-offset-4 hover:text-link-hover"
          >
            {t("login")}
          </KeepNextLink>
        </AuthFooterLine>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
