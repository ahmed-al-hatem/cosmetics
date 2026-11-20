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

/**
 * نص سعر بالدولار من فورم اللوحة ← سنت (integer)، بدون float: "9.6" ← 960، "9,60" ← 960، "12" ← 1200.
 * null ← فاضي أو مش رقم أو أكتر من خانتين عشريتين.
 */
export function parseUsdCents(text: string): number | null {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** سنت ← نص للفورم: 960 ← "9.60" (عكس parseUsdCents) */
export function usdCentsToInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}
