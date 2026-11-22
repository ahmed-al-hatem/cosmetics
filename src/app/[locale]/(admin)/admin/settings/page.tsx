import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SettingsNav } from "@/components/admin/settings-nav";
import { requireAdmin } from "@/features/auth/server/guard";
import { AdminSettingsPage } from "@/features/settings/components/admin-settings-page";
import { loadSettingsPage } from "@/features/settings/server/admin-settings";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.settings" });
  return { title: t("title") };
}

/** الإعدادات — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminSettingsRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.settings");
  const [data, me] = await Promise.all([loadSettingsPage(), requireAdmin()]);

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <SettingsNav current="general" />
      <main>
        <AdminSettingsPage data={data} meId={me.id} now={new Date()} />
      </main>
    </>
  );
}
