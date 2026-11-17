"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { Currency } from "@/config/site";
import {
  COUNTRY_COOKIE,
  CURRENCY_COOKIE,
  CURRENCY_COOKIE_MAX_AGE,
  CURRENCY_STYLE_ID,
  readCookie,
  resolveCurrency,
  USD_CSS,
} from "@/utils/currency";

/**
 * زر العملة: الكوكي + الـ `<style>` بالمتصفح — الشرح الكامل بـ `@/utils/currency`. الصفحة بتضل ●
 * لأن السيرفر بيرسم السعرين (`<CurrencyOnly>`)، والاختيار CSS بالمتصفح بس.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function applyCurrency(currency: Currency) {
  document.cookie = `${CURRENCY_COOKIE}=${currency}; path=/; max-age=${CURRENCY_COOKIE_MAX_AGE}; samesite=lax`;
  let style = document.getElementById(CURRENCY_STYLE_ID);
  if (currency === "USD" && !style) {
    style = document.createElement("style");
    style.id = CURRENCY_STYLE_ID;
    style.textContent = USD_CSS;
    document.head.appendChild(style);
  } else if (currency === "TRY") {
    style?.remove();
  }
  for (const listener of listeners) listener();
}

/** العملة المختارة بالمتصفح. بالسيرفر وقبل الـ hydration: null (ما في زر مضغوط بالـ HTML) */
export function useDisplayCurrency(defaultOther: Currency) {
  const getSnapshot = useCallback(
    () =>
      resolveCurrency(
        readCookie(document.cookie, CURRENCY_COOKIE),
        readCookie(document.cookie, COUNTRY_COOKIE),
        defaultOther,
      ),
    [defaultOther],
  );
  const currency = useSyncExternalStore<Currency | null>(subscribe, getSnapshot, () => null);
  return [currency, applyCurrency] as const;
}
