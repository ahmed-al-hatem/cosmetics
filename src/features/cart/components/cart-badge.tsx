"use client";

import { useTranslations } from "next-intl";
import { useCartCount, useCartHydrated } from "@/features/cart/hooks";

/** عدد القطع بالسلة. ما بيرسم شي قبل الـ hydration أو إذا السلة فاضية (بدون تصميم لحد DESIGN.md) */
export function CartBadge() {
  const t = useTranslations("cart");
  const hydrated = useCartHydrated();
  const count = useCartCount();

  if (!hydrated || count === 0) return null;
  return (
    <span role="status" aria-label={t("badgeLabel", { count })}>
      {count}
    </span>
  );
}
