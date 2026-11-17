"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { clearLastOrderToken, readLastOrderToken } from "@/features/orders/last-order";
import { formatOrderNumber } from "@/features/orders/order-view";
import type { LastOrderSummary } from "@/features/orders/server/track";
import { getLastOrderAction } from "@/features/orders/server/track-actions";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry } from "@/utils/format";

const STATUS_TONE: Record<LastOrderSummary["status"], string> = {
  awaiting_payment: "bg-warning text-warning-foreground",
  new: "bg-accent text-primary",
  processing: "bg-accent text-primary",
  shipped: "bg-accent text-primary",
  delivered: "bg-accent text-primary",
  cancelled: "bg-muted text-foreground-soft",
  returned: "bg-muted text-foreground-soft",
};

/** التوكن ما بيتغيّر من تبويب تاني بشي بيهمّنا هون — ما في اشتراك */
const subscribeNever = () => () => {};

const bold = (chunks: ReactNode) => (
  <strong dir="ltr" className="whitespace-nowrap">
    {chunks}
  </strong>
);

/**
 * «آخر طلب من هذا الجهاز» (S-Track) — التوكن من localStorage (`last-order.ts`)، والرقم والإجمالي
 * والحالة من السيرفر. ما في توكن أو الطلب ما عاد موجود ← ما في بطاقة (والتوكن بينمسح).
 * الصفحة ثابتة (●): السيرفر وأول render بدون بطاقة، فما في hydration mismatch.
 */
export function LastOrderCard() {
  const t = useTranslations("track");
  // السيرفر وأول render (hydration) ← null، وبعدها القيمة من localStorage
  const token = useSyncExternalStore(subscribeNever, readLastOrderToken, () => null);
  const [result, setResult] = useState<{ token: string; order: LastOrderSummary | null }>();

  useEffect(() => {
    if (!token) return;
    let active = true;
    getLastOrderAction(token)
      .then((order) => {
        if (!active) return;
        if (!order) clearLastOrderToken();
        setResult({ token, order });
      })
      // الشبكة — البطاقة إضافة، فبنخبيها بدون رسالة (الفورم تحت شغّال)
      .catch(() => active && setResult({ token, order: null }));
    return () => {
      active = false;
    };
  }, [token]);

  if (!token) return null;
  if (result?.token !== token) return <Skeleton className="h-[164px] rounded-lg" />;
  if (!result.order) return null;

  const { order } = result;
  return (
    <section
      aria-labelledby="last-order-title"
      className="flex flex-col gap-2.5 rounded-lg border border-input bg-card p-3"
    >
      <h2 id="last-order-title" className="text-lg leading-snug font-bold">
        {t("lastOrder.title")}
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {t.rich("lastOrder.number", { number: formatOrderNumber(order.orderNumber), b: bold })}
        </span>
        <strong dir="ltr" className="whitespace-nowrap">
          {formatTry(order.totalTry)}
        </strong>
      </div>
      <span
        className={cn(
          "self-start rounded-sm px-2.5 py-0.5 text-sm font-bold",
          STATUS_TONE[order.status],
        )}
      >
        {t(`status.${order.status}`)}
      </span>
      <Link
        href={{ pathname: "/order/[token]", params: { token } }}
        className={buttonVariants({ size: "lg" })}
      >
        {t("lastOrder.open")}
      </Link>
    </section>
  );
}
