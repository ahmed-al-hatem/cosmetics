"use client";

import { useTranslations } from "next-intl";
import { CurrencyOnly } from "@/components/price/currency-only";
import { useDisplayCurrency } from "@/components/price/use-display-currency";
import { supportedCurrencies, type Currency } from "@/config/site";

const SYMBOL: Record<Currency, string> = { TRY: "₺", USD: "$" };

/**
 * زر العملة بالهيدر: دايرة فيها رمز عملة العرض الحالية، والكبسة بتبدّل للتانية — عملة العرض بس
 * (الدفع دايماً بالليرة). الاختيار بكوكي، والأسعار بتتبدّل بـ CSS (`@/utils/currency`)، فما في
 * طلب للسيرفر والصفحة بتضل ●. الرمز نفسه بـ `<CurrencyOnly>` (نفس CSS الأسعار)، فالـ HTML الـ
 * static بيبيّن الرمز الصح قبل الـ hydration.
 * `defaultOther` من الإعدادات (`currency.defaultOther`) — للزائر من برا تركيا بدون اختيار.
 */
export function CurrencyToggle({ defaultOther }: { defaultOther: Currency }) {
  const t = useTranslations("site.currency");
  const [current, setCurrency] = useDisplayCurrency(defaultOther);

  function toggle() {
    // قبل الـ hydration current = null — الافتراضي بالـ CSS هو الليرة
    setCurrency((current ?? "TRY") === "TRY" ? "USD" : "TRY");
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="flex size-11 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10"
    >
      <span className="flex size-7 items-center justify-center rounded-full border-[1.5px] border-current text-[15px] leading-none font-bold">
        {supportedCurrencies.map((currency) => (
          <CurrencyOnly key={currency} currency={currency}>
            <span aria-hidden="true">{SYMBOL[currency]}</span>
            <span className="sr-only">
              {t("switch", { current: t(currency), next: t(currency === "TRY" ? "USD" : "TRY") })}
            </span>
          </CurrencyOnly>
        ))}
      </span>
    </button>
  );
}
