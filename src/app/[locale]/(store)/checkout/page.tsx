import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CheckoutPage } from "@/features/checkout/components/checkout-page";
import { getCheckoutOptions } from "@/features/checkout/server/checkout-page";
import { initLocale } from "@/i18n/locale";

/**
 * إتمام الطلب: `/checkout` (ASCII بكل اللغات، noindex — صفحة وظيفية). ● ثابتة: الولايات وطرق
 * الدفع من getCheckoutOptions (tag `settings`)، والسلة والأسعار والإرسال بالمتصفح.
 */
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await initLocale(params);
  const t = await getTranslations("checkout");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function CheckoutRoute({ params }: Props) {
  await initLocale(params);
  return <CheckoutPage options={await getCheckoutOptions()} />;
}
