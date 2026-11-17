import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LastOrderCard } from "@/features/orders/components/last-order-card";
import { TrackForm } from "@/features/orders/components/track-form";
import { getPurchaseInfo } from "@/features/settings/server/settings";
import { initLocale } from "@/i18n/locale";

/**
 * تتبّع الطلب: `/track` (تبويب «طلباتي»، ASCII، noindex). ● ثابتة: البطاقة والبحث بالمتصفح
 * (server actions)؛ واتساب المتجر من getPurchaseInfo (مكاش بـ tags).
 */
export const revalidate = 3600;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await initLocale(params);
  const t = await getTranslations("track");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function TrackRoute({ params }: Props) {
  await initLocale(params);
  const { whatsapp } = await getPurchaseInfo();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-3 pt-4 pb-6 md:px-4">
      <LastOrderCard />
      <TrackForm storeWhatsapp={whatsapp} />
    </main>
  );
}
