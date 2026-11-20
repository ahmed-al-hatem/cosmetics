import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { parseInventoryQuery } from "@/features/inventory/admin";
import { AdminInventoryPage } from "@/features/inventory/components/admin-inventory-page";
import { loadInventoryPage } from "@/features/inventory/server/inventory";
import { initLocale } from "@/i18n/locale";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.inventory" });
  return { title: t("title") };
}

/** المخزون — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminInventoryRoute({ params, searchParams }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.inventory");
  const query = parseInventoryQuery(await searchParams);
  const data = await loadInventoryPage(query);

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <main>
        <AdminInventoryPage query={query} data={data} now={new Date()} />
      </main>
    </>
  );
}
