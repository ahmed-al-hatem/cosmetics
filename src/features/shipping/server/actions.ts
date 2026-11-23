"use server";

import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { ShippingErrorCode } from "../errors";
import { shippingFormSchema } from "../schemas";
import { saveShipping } from "./shipping";

export type SaveShippingResult = ActionResult<
  void,
  ShippingErrorCode | AuthErrorCode | CommonErrorCode
>;

/**
 * حفظ جدول الشحن. ما في صفحة متجر مكاشة بتعرض الأسعار (السلة والـ checkout بيسعّروا من الـ DB
 * مباشرة)، فما في revalidate؛ الواجهة بتعمل `router.refresh()`.
 */
export async function saveShippingAction(raw: unknown): Promise<SaveShippingResult> {
  try {
    await requireAdmin();
    const parsed = shippingFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await saveShipping(parsed.data);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<ShippingErrorCode | AuthErrorCode>(e);
  }
}
