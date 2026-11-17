import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { clientEnv } from "@/config/env";
import { OrderPage } from "@/features/orders/components/order-page";
import { formatOrderNumber } from "@/features/orders/order-view";
import { loadOrderPage } from "@/features/orders/server/order-page";
import { initLocale } from "@/i18n/locale";
import { getPathname } from "@/i18n/navigation";

/**
 * صفحة الطلب: `/order/<token>` (ASCII، noindex). ƒ عمداً: الحالة بتتغيّر من الـ cron (انتهاء المهلة)
 * واللوحة، ولكل طلب صفحته — ISR كان رح يخزّن صفحة فيها بيانات طلب على الـ CDN ويعرض حالة قديمة.
 * غلط بالتوكن ← 404 (ما بيكشف إذا الطلب موجود).
 */
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; token: string }> };

async function load(params: Props["params"]) {
  const locale = await initLocale(params);
  const { token } = await params;
  const order = await loadOrderPage(token);
  if (!order) notFound();
  return { locale, token, order };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { order } = await load(params);
  const t = await getTranslations("order");
  return {
    title: t("metaTitle", { number: formatOrderNumber(order.orderNumber) }),
    robots: { index: false, follow: false },
  };
}

export default async function OrderRoute({ params }: Props) {
  const { locale, token, order } = await load(params);
  const orderUrl =
    clientEnv.NEXT_PUBLIC_SITE_URL +
    getPathname({ locale, href: { pathname: "/order/[token]", params: { token } } });
  return <OrderPage order={order} token={token} orderUrl={orderUrl} />;
}
