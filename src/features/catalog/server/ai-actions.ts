"use server";

import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import type { AiCopyErrorCode } from "@/features/catalog/errors";
import { productCopySchema } from "@/features/catalog/schemas";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { generateProductCopy, type ProductCopyResult } from "./ai-copy";

type Codes = AiCopyErrorCode | AuthErrorCode | CommonErrorCode;

/**
 * مساعد الكتابة بفورم المنتج (أدمن بس). بيرجّع نص للحقل — ما بيحفظ شي؛ الحفظ بالفورم العادي
 * بعد ما الأدمن يراجع ويعدّل.
 */
export async function generateProductCopyAction(
  input: unknown,
): Promise<ActionResult<ProductCopyResult, Codes>> {
  // من أول الـ action حتى المدة بالسجل تشمل الجلسة كمان
  const startedAt = Date.now();
  try {
    const admin = await requireAdmin();
    const parsed = productCopySchema.safeParse(input);
    if (!parsed.success) return toActionResult(parsed.error);
    return { ok: true, data: await generateProductCopy(parsed.data, admin.id, startedAt) };
  } catch (e) {
    return toActionResult(e);
  }
}
