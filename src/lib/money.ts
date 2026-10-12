export { usdCentsToTry } from "@/db/schema";

/** أرقام لاتينية واضحة حتى بالواجهة العربية: ‏١٢٣ ← 123 */
const tryFormatter = new Intl.NumberFormat("ar-u-nu-latn", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
});

const usdFormatter = new Intl.NumberFormat("ar-u-nu-latn", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

export const formatTry = (amount: number) => tryFormatter.format(amount);
export const formatUsdCents = (cents: number) => usdFormatter.format(cents / 100);
