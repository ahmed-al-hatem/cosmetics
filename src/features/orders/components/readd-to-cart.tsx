"use client";

import { useTranslations } from "next-intl";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { useCartActions, useCartHydrated } from "@/features/cart/hooks";
import { useRouter } from "@/i18n/navigation";

/**
 * "أعد المنتجات للسلة" (طلب انتهت مهلته): بيضيف `{ variantId, quantity }` بس، والسلة بتسعّر بأسعار
 * اليوم عبر priceCartAction (المتوفر والمؤرشف بيتعدّل هناك متل أي سلة). الزر بيستنى قراءة السلة من
 * localStorage، وإلا الـ rehydrate بيمسح الإضافة.
 */
export function ReaddToCart({ items }: { items: { variantId: number; quantity: number }[] }) {
  const t = useTranslations("order.expired");
  const toast = useToast();
  const router = useRouter();
  const hydrated = useCartHydrated();
  const { add } = useCartActions();

  function readd() {
    let all = true;
    for (const item of items) all = add(item.variantId, item.quantity) && all;
    if (!all) toast.show(t("cartFull"));
    router.push("/cart");
  }

  return (
    <Button variant="buy" disabled={!hydrated} onClick={readd}>
      {t("readd")}
    </Button>
  );
}
