import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { parseAdminOrdersQuery } from "@/features/orders/admin";
import { AdminOrdersExport } from "@/features/orders/components/admin-orders-export";
import { AdminOrdersPage } from "@/features/orders/components/admin-orders-page";
import { listAdminOrders } from "@/features/orders/server/admin-orders";
import { initLocale } from "@/i18n/locale";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.orders" });
  return { title: t("title") };
}

/** قائمة الطلبات — ƒ (الصلاحية والفلاتر من الطلب نفسه). الحماية بالـ layout (requireAdminPage) */
export default async function AdminOrdersRoute({ params, searchParams }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.orders");
  const query = parseAdminOrdersQuery(await searchParams);
  const list = await listAdminOrders(query);

  return (
    <>
      <AdminPageHeader title={t("title")} aside={<AdminOrdersExport query={query} />} />
      <main>
        <AdminOrdersPage query={query} list={list} now={new Date()} />
      </main>
    </>
  );
}
