import type { ReactNode } from "react";
import type { Currency } from "@/config/site";

/**
 * جزء بيظهر بعملة عرض وحدة بس — `display: contents`، فما بيأثّر على التخطيط. القاعدة بـ
 * globals.css (الافتراضي ₺) و `USD_CSS` بـ `@/utils/currency`. بيشتغل بالسيرفر والكلاينت.
 */
export function CurrencyOnly({ currency, children }: { currency: Currency; children: ReactNode }) {
  return <span data-currency-only={currency}>{children}</span>;
}
