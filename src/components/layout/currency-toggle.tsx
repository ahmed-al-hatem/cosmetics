"use client";

import { useTranslations } from "next-intl";
import { useDisplayCurrency } from "@/components/price/use-display-currency";
import { supportedCurrencies, type Currency } from "@/config/site";
import { cn } from "@/utils/cn";

const SYMBOL: Record<Currency, string> = { TRY: "₺", USD: "$" };

/**
 * زر ₺ / $ بشريط الشحن — عملة العرض بس (الدفع دايماً بالليرة). الاختيار بكوكي، والأسعار
 * بتتبدّل بـ CSS (`@/utils/currency`)، فما في طلب للسيرفر والصفحة بتضل ●.
 * `defaultOther` من الإعدادات (`currency.defaultOther`) — للزائر من برا تركيا بدون اختيار.
 */
export function CurrencyToggle({ defaultOther }: { defaultOther: Currency }) {
  const t = useTranslations("site.currency");
  const [current, setCurrency] = useDisplayCurrency(defaultOther);

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="flex shrink-0 overflow-hidden rounded-full border border-faint"
    >
      {supportedCurrencies.map((currency) => {
        const on = current === currency;
        return (
          <button
            key={currency}
            type="button"
            aria-pressed={current === null ? undefined : on}
            onClick={() => setCurrency(currency)}
            className={cn(
              "h-[30px] min-w-11 cursor-pointer text-caption font-bold transition-colors",
              on ? "bg-primary text-primary-foreground" : "bg-background text-foreground",
            )}
          >
            <span aria-hidden="true">{SYMBOL[currency]}</span>
            <span className="sr-only">{t(currency)}</span>
          </button>
        );
      })}
    </div>
  );
}
