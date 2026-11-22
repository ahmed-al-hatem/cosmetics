import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminProductForm } from "@/features/catalog/components/admin-product-form";
import {
  listBrandOptions,
  listCategoryOptions,
  loadAdminProductForm,
} from "@/features/catalog/server/admin-products";
import { getCurrentRate, getSettings } from "@/features/settings/server/settings";
import { initLocale } from "@/i18n/locale";
import { getAiRuntime } from "@/features/ai/server/settings";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.product" });
  return { title: t("editTitle") };
}

/** تعديل منتج (canvas `M-AddFilled`) — ƒ. الحماية بالـ layout */
export default async function AdminEditProductRoute({ params }: Props) {
  await initLocale(params);
  const { id } = await params;
  const productId = /^\d{1,9}$/.test(id) ? Number(id) : null;
  if (!productId) notFound();

  const [product, categories, brands, rate, settings] = await Promise.all([
    loadAdminProductForm(productId),
    listCategoryOptions(),
    listBrandOptions(),
    getCurrentRate(),
    getSettings(),
  ]);
  if (!product) notFound();

  return (
    <AdminProductForm
      // منتج تاني (أو بعد الحفظ) ← فورم جديد بالقيم الجديدة
      key={`${product.id}`}
      product={product}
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
