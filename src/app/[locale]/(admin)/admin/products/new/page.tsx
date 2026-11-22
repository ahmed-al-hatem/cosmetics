import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminProductForm } from "@/features/catalog/components/admin-product-form";
import { listBrandOptions, listCategoryOptions } from "@/features/catalog/server/admin-products";
import { getCurrentRate, getSettings } from "@/features/settings/server/settings";
import { initLocale } from "@/i18n/locale";
import { getAiRuntime } from "@/features/ai/server/settings";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.product" });
  return { title: t("newTitle") };
}

/** منتج جديد (canvas `M-Add`) — ƒ. الحماية بالـ layout */
export default async function AdminNewProductRoute({ params }: Props) {
  await initLocale(params);
  const [categories, brands, rate, settings] = await Promise.all([
    listCategoryOptions(),
    listBrandOptions(),
    getCurrentRate(),
    getSettings(),
  ]);
  return (
    <AdminProductForm
      product={null}
      categories={categories}
      brands={brands}
      rate={rate}
      defaults={{
        lowStockThreshold: settings.inventory.defaultLowStockThreshold,
        desi: settings.shipping.defaultDesi,
      }}
      ai={await aiForForm()}
    />
  );
}

/** للفورم: تشغيل الزر وكلمات التنبيه بس — الاتصال (فيه المفتاح) ما بيطلع للمتصفح */
async function aiForForm() {
  const runtime = await getAiRuntime();
  return {
    enabled: runtime.enabled && runtime.connection !== null,
    blockedTerms: runtime.blockedTerms,
  };
}
