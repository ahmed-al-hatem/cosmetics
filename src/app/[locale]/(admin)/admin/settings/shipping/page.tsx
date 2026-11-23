import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SettingsNav } from "@/components/admin/settings-nav";
import { AdminShippingPage } from "@/features/shipping/components/admin-shipping-page";
import { loadShippingPage } from "@/features/shipping/server/shipping";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.shipping" });
  return { title: t("title") };
}

/** جدول الشحن — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminShippingRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.settings");
  const data = await loadShippingPage();

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <SettingsNav current="shipping" />
      <main>
        <AdminShippingPage data={data} />
      </main>
    </>
  );
}
