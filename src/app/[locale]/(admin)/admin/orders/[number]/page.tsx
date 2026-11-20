import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { requireAdminPage } from "@/features/auth/server/guard";
import { AdminOrderPage } from "@/features/orders/components/admin-order-page";
import { statusBadge } from "@/features/orders/components/admin-format";
import { loadAdminOrder } from "@/features/orders/server/admin-orders";
import { parseOrderNumber } from "@/features/orders/track";
import { initLocale } from "@/i18n/locale";
import { cn } from "@/utils/cn";

type Props = { params: Promise<{ locale: string; number: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const { number } = await params;
  const t = await getTranslations({ locale, namespace: "admin.order" });
  return { title: t("metaTitle", { number: `#${number}` }) };
}

/** صفحة طلب باللوحة — ƒ. `requireAdminPage` هون كمان لأن الـ actorId لازم للرابط الموقّع للإشعار */
export default async function AdminOrderRoute({ params }: Props) {
  await initLocale(params);
  const { number } = await params;
  const admin = await requireAdminPage();
  const orderNumber = parseOrderNumber(decodeURIComponent(number));
  if (orderNumber === null) notFound();

  const order = await loadAdminOrder(orderNumber, admin.id);
  if (!order) notFound();

  const t = await getTranslations();
  const badge = statusBadge(t as never, order);

  return (
    <>
      <AdminPageHeader
        title={t("admin.order.title", { number: `#${order.orderNumber}` })}
        backHref="/admin/orders"
        aside={
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
              badge.tone,
            )}
          >
            {badge.label}
          </span>
        }
      />
      <main>
        <AdminOrderPage order={order} now={new Date()} />
      </main>
    </>
  );
}
