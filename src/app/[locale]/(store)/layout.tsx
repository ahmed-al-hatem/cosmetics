import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { BottomTabs } from "@/components/layout/bottom-tabs";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { CurrencyScript } from "@/components/price/currency-script";
import { Toaster } from "@/components/ui/sonner";
import { listPublishedPages } from "@/features/content/server/pages";
import {
  getCurrencyDefaultOther,
  getFreeShippingThresholdTry,
  getStoreProfile,
} from "@/features/settings/server/settings";
import { initLocale } from "@/i18n/locale";

/**
 * هيكل المتجر — DESIGN.md §4. البيانات مكاشة بـ tags (`settings`، `exchange-rate`، `content-pages`)،
 * فالصفحات بتضل ● (ISR) وبتتحدّث لما الأدمن يعدّل الإعدادات أو سعر الصرف.
 */
export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await initLocale(params);
  const [t, profile, freeShippingThresholdTry, currencyDefaultOther, pages] = await Promise.all([
    getTranslations("site"),
    getStoreProfile(),
    getFreeShippingThresholdTry(),
    getCurrencyDefaultOther(),
    listPublishedPages(locale),
  ]);
  const storeName = profile.name[locale] || profile.name.ar || t("name");

  return (
    // pb: مساحة بقد شريط الشراء الثابت (صفحة المنتج) حتى ما يغطّي الفوتر — 0 بباقي الصفحات
    <div className="flex min-h-dvh flex-col pb-[var(--buy-bar-h,0px)]">
      {/* عملة العرض قبل أول رسم (بدون وميض) — `@/utils/currency` */}
      <CurrencyScript defaultOther={currencyDefaultOther} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-4 focus:py-3 focus:font-bold"
      >
        {t("skipToContent")}
      </a>
      <SiteHeader
        storeName={storeName}
        freeShippingThresholdTry={freeShippingThresholdTry}
        defaultCurrencyOther={currencyDefaultOther}
      />
      <div id="main" className="flex flex-1 flex-col">
        {/* حالة الفلاتر بالرابط (القوائم). الـ adapter ما بيقرأ الرابط بنفسه، فالصفحات بتضل ● */}
        <NuqsAdapter>{children}</NuqsAdapter>
      </div>
      <SiteFooter profile={profile} pages={pages} locale={locale} />
      <BottomTabs />
      <Toaster />
    </div>
  );
}
