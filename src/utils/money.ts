/** حساب المبالغ فقط. التنسيق للعرض بـ @/utils/format */

/**
 * تحويل دولار → ليرة بتقريب للأعلى، بحساب صحيح بدون أخطاء float.
 * rate: نص مثل "34.2150" (كما يرجع من numeric)
 */
export function usdCentsToTry(usdCents: number, rate: string): number {
  const rate4 = Math.round(Number(rate) * 10_000); // 34.2150 → 342150
  // usdCents/100 * rate4/10000 = usdCents*rate4 / 1_000_000
  return Math.ceil((usdCents * rate4) / 1_000_000);
}
