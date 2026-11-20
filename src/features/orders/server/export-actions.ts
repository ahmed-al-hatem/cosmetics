"use server";

import { getTranslations } from "next-intl/server";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import { parseAdminOrdersQuery } from "@/features/orders/admin";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { EXPORT_COLUMNS, exportOrdersFile } from "./export";

export type ExportOrdersResult = ActionResult<
  { file: string; count: number },
  AuthErrorCode | CommonErrorCode
>;

/**
 * تصدير الطلبات (زر «تصدير Excel» بقائمة الطلبات) — بنفس فلاتر الرابط الحالي. الفلاتر بتمرّ من
 * `parseAdminOrdersQuery` (قيمة غريبة ← الافتراضي، متل الصفحة).
 */
export async function exportOrdersAction(
  params: Record<string, string>,
): Promise<ExportOrdersResult> {
  try {
    await requireAdmin();
    const query = parseAdminOrdersQuery(typeof params === "object" && params ? params : {});
    const [t, tStatus, tPayment, tPaymentStatus] = await Promise.all([
      getTranslations("admin.orders.export.columns"),
      getTranslations("admin.status"),
      getTranslations("admin.payment"),
      getTranslations("admin.paymentStatus"),
    ]);
    const { bytes, count } = await exportOrdersFile(query, {
      columns: Object.fromEntries(EXPORT_COLUMNS.map((c) => [c, t(c)])) as Record<
        (typeof EXPORT_COLUMNS)[number],
        string
      >,
      status: (tab) => tStatus(tab),
      payment: (m) => tPayment(m as "cod"),
      paymentStatus: (s) => tPaymentStatus(s as "pending"),
    });
    return { ok: true, data: { file: Buffer.from(bytes).toString("base64"), count } };
  } catch (e) {
    return toActionResult<AuthErrorCode>(e);
  }
}
