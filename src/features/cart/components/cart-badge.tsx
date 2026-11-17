"use client";

import { useTranslations } from "next-intl";
import { useCartCount, useCartHydrated } from "@/features/cart/hooks";
import { cn } from "@/utils/cn";

/**
 * عدد القطع بالسلة (DESIGN.md §6 Badge `count`). ما بيرسم شي قبل الـ hydration أو إذا السلة فاضية.
 * `tone`: `onBrand` (أبيض على شريط الهيدر الأخضر) أو `alert` (أحمر على شريط التبويبات).
 * الموضع (absolute...) من `className` حسب المكان.
 */
export function CartBadge({
  tone = "onBrand",
  className,
}: {
  tone?: "onBrand" | "alert";
  className?: string;
}) {
  const t = useTranslations("cart");
  const hydrated = useCartHydrated();
  const count = useCartCount();

  if (!hydrated || count === 0) return null;
  return (
    <span
      role="status"
      aria-label={t("badgeLabel", { count })}
      className={cn(
        "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs leading-none font-bold tabular-nums",
        tone === "onBrand" ? "bg-white text-foreground" : "bg-sale-flag text-white",
        className,
      )}
    >
      {/* key: يعيد التركيب مع كل تغيير بالعدد ← حركة "bump" (DESIGN.md §9) */}
      <span key={count} className="animate-bump" aria-hidden="true">
        {count}
      </span>
    </span>
  );
}
