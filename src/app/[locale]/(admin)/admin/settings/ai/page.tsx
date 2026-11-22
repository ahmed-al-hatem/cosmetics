import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SettingsNav } from "@/components/admin/settings-nav";
import { AdminAiSettings } from "@/features/ai/components/admin-ai-settings";
import { loadAiSettingsPage } from "@/features/ai/server/settings";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.ai" });
  return { title: t("title") };
}

/** المساعد الذكي — ƒ. الحماية بالـ layout (requireAdminPage)؛ المفتاح ما بيوصل للصفحة */
export default async function AdminAiSettingsRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.settings");
  const data = await loadAiSettingsPage();

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <SettingsNav current="ai" />
      <main>
        <AdminAiSettings data={data} />
      </main>
    </>
  );
}
