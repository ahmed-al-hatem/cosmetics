import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Toaster } from "@/components/ui/sonner";
import { initLocale } from "@/i18n/locale";
import { requireAdminPage } from "@/features/auth/server/guard";
import { countLowStock } from "@/features/inventory/server/inventory";
import { countOrdersNeedingAction } from "@/features/orders/server/admin-orders";
import { AdminShell } from "@/components/admin/admin-shell";

/**
 * الـ metadata بتنحسب بشكل منفصل عن الـ layout: بدون الـ guard هون، صفحة الـ 404 لحساب زبون
 * كانت تطلع بعنوان الصفحة ("لوحة التحكم") وتكشف إنه في لوحة. getSession مكاش لكل request.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  await initLocale(params);
  await requireAdminPage();
  return { robots: { index: false, follow: false } };
}

/**
 * كل صفحات اللوحة تحت هالـ layout — الصلاحية من الـ DB (requireAdminPage)، مش من الكوكي بس.
 * الشارات = طلبات بتحتاج إجراء (إشعارات للمراجعة + بانتظار الدفع + جديد)، وأحجام بحد تنبيه المخزون.
 */
export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  await initLocale(params);
  const admin = await requireAdminPage();
  const [orders, inventory] = await Promise.all([countOrdersNeedingAction(), countLowStock()]);
  return (
    <AdminShell admin={admin} badges={{ orders, inventory }}>
      {children}
      <Toaster />
    </AdminShell>
  );
}
