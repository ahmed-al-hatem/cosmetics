import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CartPage } from "@/features/cart/components/cart-page";
import { getPurchaseInfo } from "@/features/settings/server/settings";
import { initLocale } from "@/i18n/locale";

/**
 * السلة: `/cart` (ASCII بكل اللغات، noindex — صفحة وظيفية). ● ثابتة: البنود والأسعار بالمتصفح
 * عبر priceCartAction؛ ملاحظة الدفع من getPurchaseInfo (مكاشة بـ tags، بتتحدّث مع الإعدادات).
 */
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await initLocale(params);
  const t = await getTranslations("cart");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function CartRoute({ params }: Props) {
  await initLocale(params);
  return <CartPage purchase={await getPurchaseInfo()} />;
}
