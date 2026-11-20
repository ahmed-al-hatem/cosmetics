"use server";

import { updateTag } from "next/cache";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import { revalidateLocalePath } from "@/i18n/revalidate";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { InventoryErrorCode } from "../errors";
import { batchDepletedSchema, stockAdjustSchema } from "../schemas";
import { adjustStock, setBatchDepleted } from "./inventory";

/**
 * أكشنات صفحة المخزون. `requireAdmin()` أول شي (قبل Zod). التعديل بيغيّر «متوفر / غير متوفر»
 * بالمتجر، فبعده `updateTag(tags.catalog)` + صفحات المنتج وتصنيفه. الدفعات للوحة بس — ما في revalidate.
 */

type Codes = InventoryErrorCode | AuthErrorCode | CommonErrorCode;

export type AdjustStockResult = ActionResult<{ onHand: number; reserved: number }, Codes>;
export type BatchResult = ActionResult<void, Codes>;

export async function adjustStockAction(raw: unknown): Promise<AdjustStockResult> {
  let result: Awaited<ReturnType<typeof adjustStock>>;
  try {
    const admin = await requireAdmin();
    const parsed = stockAdjustSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await adjustStock(admin.id, parsed.data);
  } catch (e) {
    return toActionResult<InventoryErrorCode | AuthErrorCode>(e);
  }
  updateTag(tags.catalog);
  for (const path of result.paths) revalidateLocalePath(path);
  return { ok: true, data: { onHand: result.onHand, reserved: result.reserved } };
}

export async function setBatchDepletedAction(raw: unknown): Promise<BatchResult> {
  try {
    await requireAdmin();
    const parsed = batchDepletedSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await setBatchDepleted(parsed.data.batchId, parsed.data.depleted);
  } catch (e) {
    return toActionResult<InventoryErrorCode | AuthErrorCode>(e);
  }
  return { ok: true, data: undefined };
}
