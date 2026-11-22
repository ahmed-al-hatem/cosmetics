import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { AdminPageEditor } from "@/features/content/components/admin-page-editor";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.pages" });
  return { title: t("newTitle") };
}

/** صفحة محتوى جديدة — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminNewPageRoute({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.pages");
  return (
    <>
      <AdminPageHeader title={t("newTitle")} backHref="/admin/pages" />
      <main>
        <AdminPageEditor page={null} />
      </main>
    </>
  );
}
