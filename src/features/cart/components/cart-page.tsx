import { getTranslations } from "next-intl/server";
import type { PurchaseInfo } from "@/features/settings/server/settings";
import { CartView } from "./cart-view";

/**
 * `/cart` — الهيكل من السيرفر (●)، والمحتوى كله بالمتصفح (السلة بـ localStorage).
 * الملاحظة تحت زر "إتمام الطلب" من الإعدادات (طرق الدفع المفعّلة ومهلة الحجز)، مش نص ثابت.
 */
export async function CartPage({ purchase }: { purchase: PurchaseInfo }) {
  const [t, tMethods] = await Promise.all([
    getTranslations("cart.summary"),
    getTranslations("catalog.product.notes"),
  ]);
  const parts: string[] = [];
  if (purchase.paymentMethods.length > 0) {
    parts.push(
      t("payment", {
        methods: purchase.paymentMethods.map((m) => tMethods(`methods.${m}`)).join(tMethods("or")),
      }),
    );
  }
  if (purchase.reservationHours !== null) {
    parts.push(t("reservation", { hours: purchase.reservationHours }));
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col px-3 pt-3 pb-6 md:px-4 lg:px-6">
      <CartView note={parts.length ? parts.join(" ") : null} />
    </main>
  );
}
