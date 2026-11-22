import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SettingsNav } from "@/components/admin/settings-nav";
import {
  AdminPagesList,
  PAGE_TABS,
  type PageTab,
} from "@/features/content/components/admin-pages-list";
import { listAdminPages } from "@/features/content/server/pages";
import { initLocale } from "@/i18n/locale";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.pages" });
  return { title: t("title") };
}

/** صفحات المحتوى — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminPagesRoute({ params, searchParams }: Props) {
  await initLocale(params);
  const [t, { status }, pages] = await Promise.all([
    getTranslations("admin.settings"),
    searchParams,
    listAdminPages(),
  ]);
  const tab = (PAGE_TABS as readonly string[]).includes(String(status))
    ? (status as PageTab)
    : "all";

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <SettingsNav current="pages" />
      <main>
        <AdminPagesList pages={pages} tab={tab} />
      </main>
    </>
  );
}
