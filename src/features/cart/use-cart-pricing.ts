"use client";

import { useEffect, useState } from "react";
import { useCartActions } from "@/features/cart/hooks";
import { priceCartAction } from "@/features/cart/server/actions";
import type { PricedCart } from "@/features/cart/server/price-cart";
import type { CartLine } from "@/features/cart/store";

/** تجميع ضغطات العدّاد السريعة بطلب تسعير واحد */
const DEBOUNCE_MS = 250;

type Result = {
  /** المدخل اللي انسعّر (JSON) — مختلف عن الحالي ← التسعير جاري */
  key: string | null;
  data: PricedCart | null;
  error: boolean;
};

/**
 * تسعير السلة بالسيرفر (`priceCartAction`) كل ما تتغيّر البنود — السلة، والـ checkout مع
 * `provinceId` (أجرة الشحن النهائية للولاية). `items = null` ← لسا ما انقرت السلة (قبل الـ
 * hydration). `reduced` / `unavailable` ← `applyReduced` على الـ store و `updated = true` (رسالة
 * للزبون لحد ما يسكّرها)؛ تغيّر البنود بيعيد التسعير لحاله.
 * `data` بتضل آخر نتيجة ناجحة خلال إعادة التسعير، فالصفحة ما بتفضى.
 */
export function useCartPricing(items: CartLine[] | null, provinceId?: number) {
  const { applyReduced } = useCartActions();
  const [result, setResult] = useState<Result>({ key: null, data: null, error: false });
  const [updated, setUpdated] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const key = items && items.length > 0 ? JSON.stringify({ items, provinceId }) : null;

  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await priceCartAction(JSON.parse(key));
        if (cancelled) return;
        if (!res.ok) {
          setResult((r) => ({ ...r, key, error: true }));
          return;
        }
        const { reduced, unavailable } = res.data;
        setResult({ key, data: res.data, error: false });
        if (reduced.length > 0 || unavailable.length > 0) {
          applyReduced(reduced, unavailable);
          setUpdated(true);
        }
      } catch {
        // انقطاع الشبكة أو السيرفر — نفس رسالة الخطأ مع "إعادة المحاولة"
        if (!cancelled) setResult((r) => ({ ...r, key, error: true }));
      }
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key, attempt, applyReduced]);

  const settled = key !== null && result.key === key;
  return {
    data: result.data,
    /** `data` تبع المدخل الحالي (مش نتيجة قديمة لبنود أو ولاية تانية) */
    current: settled && !result.error,
    status: key === null ? "idle" : !settled ? "loading" : result.error ? "error" : "ready",
    updated,
    dismissUpdated: () => setUpdated(false),
    /** إعادة التسعير (بعد خطأ، أو بعد ما السيرفر قال إن السعر تغيّر) */
    retry: () => {
      setResult((r) => ({ ...r, key: null, error: false }));
      setAttempt((n) => n + 1);
    },
  } as const;
}
