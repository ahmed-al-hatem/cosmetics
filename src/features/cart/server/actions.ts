"use server";

import { priceCartInputSchema } from "@/features/cart/schemas";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { priceCart, type PricedCart } from "./price-cart";

export type PriceCartResult = ActionResult<PricedCart, "NO_EXCHANGE_RATE" | CommonErrorCode>;

/**
 * صفحة السلة بتستدعيه بعد الـ hydration بالبنود من الـ store (`{ items }`)، والـ checkout
 * مع الولاية (`{ items, provinceId }`) ← أجرة الشحن النهائية.
 * - `unavailable` / `reduced` → `applyReduced` على الـ store + رسالة للزبون
 * - قراءة فقط وأسعار عامة: بدون Turnstile ولا جلسة
 */
export async function priceCartAction(raw: unknown): Promise<PriceCartResult> {
  const parsed = priceCartInputSchema.safeParse(raw);
  if (!parsed.success) return toActionResult(parsed.error);

  try {
    const { items, provinceId } = parsed.data;
    return { ok: true, data: await priceCart(items, { provinceId }) };
  } catch (e) {
    return toActionResult<"NO_EXCHANGE_RATE">(e);
  }
}
