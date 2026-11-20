import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthFooterLine, AuthShell } from "@/features/auth/components/auth-shell";
import { KeepNextLink } from "@/features/auth/components/keep-next-link";
import { LoginForm } from "@/features/auth/components/login-form";
import { Link } from "@/i18n/navigation";
import { initLocale } from "@/i18n/locale";

const LINK =
  "inline-flex min-h-11 items-center px-1 font-bold text-link underline underline-offset-4 hover:text-link-hover";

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
    <AuthShell
      title={t("title")}
      intro={t("intro")}
      footer={
        <>
          <Link href="/forgot-password" className={LINK}>
            {t("forgot")}
          </Link>
          <AuthFooterLine>
            {t("noAccount")}
            <KeepNextLink href="/register" className={LINK}>
              {t("register")}
            </KeepNextLink>
          </AuthFooterLine>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
