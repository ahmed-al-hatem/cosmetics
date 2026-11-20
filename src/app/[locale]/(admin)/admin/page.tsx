import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { Link } from "@/i18n/navigation";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.home" });
  return { title: t("title") };
}

// placeholder — النظرة العامة بجلسة 8.6. الخروج هون للموبايل (على سطح المكتب بالقائمة الجانبية)
export default async function AdminHomePage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.home");

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <main className="flex flex-col items-start gap-4 p-4 md:px-6">
        <p className="leading-relaxed text-foreground-soft">{t("soon")}</p>
        <Button asChild size="default">
          <Link href="/admin/orders">{t("openOrders")}</Link>
        </Button>
        <SignOutButton className="md:hidden" />
      </main>
    </>
  );
}
