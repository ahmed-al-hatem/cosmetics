"use server";

import { cartItemsSchema } from "@/features/cart/schemas";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { priceCart, type PricedCart } from "./price-cart";

export type PriceCartResult = ActionResult<PricedCart, "NO_EXCHANGE_RATE" | CommonErrorCode>;

/**
 * صفحة السلة بتستدعيه بعد الـ hydration بالبنود من الـ store.
 * - `unavailable` / `reduced` → `applyReduced` على الـ store + رسالة للزبون
 * - قراءة فقط وأسعار عامة: بدون Turnstile ولا جلسة
 */
export async function priceCartAction(raw: unknown): Promise<PriceCartResult> {
  const parsed = cartItemsSchema.safeParse(raw);
  if (!parsed.success) return toActionResult(parsed.error);

  try {
    return { ok: true, data: await priceCart(parsed.data) };
  } catch (e) {
    return toActionResult<"NO_EXCHANGE_RATE">(e);
  }
}
