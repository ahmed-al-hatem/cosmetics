/**
 * تنبيهات تيليجرام للمخزون والحجوزات (نقي — بدون DB).
 *
 * ما في عمود «انبعت التنبيه» (بدون migration): التنبيه بينبعت لحظة **التغيير** نفسه، فبيطلع مرة
 * وحدة طبيعياً — المخزون القليل لما طلب بينزّل المتاح من فوق الحد لعنده أو تحته، والحجز القريب
 * لما مهلته بتدخل نافذة الـ cron (15 دقيقة) على بعد 6 ساعات.
 */

export type LowStockLine = {
  variantId: number;
  name: string;
  label: string | null;
  sku: string | null;
  /** قبل حجز هالطلب (من الصف المقفول) */
  stockOnHand: number;
  stockReserved: number;
  lowStockThreshold: number | null;
  /** الكمية اللي انحجزت */
  quantity: number;
};

export type LowStockAlert = {
  variantId: number;
  name: string;
  label: string | null;
  sku: string | null;
  available: number;
};

/** الأحجام اللي هالطلب نزّل متاحها من فوق حدّها لعنده أو تحته (حد الحجم ?? الافتراضي) */
export function lowStockCrossings(
  lines: readonly LowStockLine[],
  defaultThreshold: number,
): LowStockAlert[] {
  return lines.flatMap((l) => {
    const threshold = l.lowStockThreshold ?? defaultThreshold;
    const before = l.stockOnHand - l.stockReserved;
    const after = before - l.quantity;
    if (before <= threshold || after > threshold) return [];
    return [{ variantId: l.variantId, name: l.name, label: l.label, sku: l.sku, available: after }];
  });
}

/** فاصل الـ cron (`/api/cron/expire-orders`) — النافذة بطوله حتى كل طلب ينبّه مرة */
export const CRON_INTERVAL_MS = 15 * 60_000;
/** قديش قبل انتهاء المهلة بينبعت التنبيه (نفس «قريب» بقائمة الطلبات، `DUE_SOON_MS`) */
export const DUE_SOON_ALERT_MS = 6 * 3_600_000;

/** طلبات مهلتها بـ (from, to] بتنبّه بهالتشغيل */
export function dueSoonWindow(now: Date): { from: Date; to: Date } {
  const to = new Date(now.getTime() + DUE_SOON_ALERT_MS);
  return { from: new Date(to.getTime() - CRON_INTERVAL_MS), to };
}
