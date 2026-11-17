"use client";

import { useSyncExternalStore } from "react";
import { ClockIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Banner } from "@/components/states/banner";
import { formatDateTime } from "@/utils/format";
import { timeLeft } from "@/features/orders/order-view";

/** ساعة مشتركة بتدق كل 30 ثانية — بس وقت في مكون مشترك */
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let now = 0;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const l of listeners) l();
    }, 30_000);
  }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/**
 * الوقت الحالي بالمتصفح (null بالسيرفر وبأول render ← بدون hydration mismatch،
 * والصفحة بتعرض الموعد المطلق لحد ما يجهز).
 */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

/** نفس القيمة لحد الدقة الجاية (useSyncExternalStore بيطلب snapshot ثابت) */
function getSnapshot() {
  if (!now) now = Date.now();
  return now;
}

/** "21 ساعة و 40 دقيقة"، أو null إذا خلصت المهلة */
function useLeftText(due: string, current: number): string | null {
  const t = useTranslations("order.left");
  const left = timeLeft(new Date(due), new Date(current));
  if (!left) return null;
  const hours = t("hours", { hours: left.hours });
  const minutes = t("minutes", { minutes: left.minutes });
  return left.hours === 0 ? minutes : left.minutes === 0 ? hours : t("both", { hours, minutes });
}

const bold = (chunks: React.ReactNode) => <strong>{chunks}</strong>;

/**
 * تنبيه مهلة الحجز (S-Order، OrderStates 2). الموعد المطلق من السيرفر (توقيت إسطنبول)،
 * والوقت الباقي بيتحدّث بالمتصفح كل 30 ثانية.
 * - `hold`: حجز بانتظار الدفع (حوالة / واتساب).
 * - `rejected`: الإشعار انرفض والعدّاد رجع.
 */
export function ReservationNotice({
  due,
  method,
  kind,
}: {
  due: string;
  method: "bank_transfer" | "whatsapp";
  kind: "hold" | "rejected";
}) {
  const t = useTranslations("order.reservation");
  const current = useNow();

  return (
    <Banner tone="warning" icon={ClockIcon}>
      {current === null ? (
        kind === "hold" ? (
          t(method, { deadline: formatDateTime(new Date(due)) })
        ) : (
          t("rejectedNoDeadline")
        )
      ) : (
        <NoticeText due={due} current={current} method={method} kind={kind} />
      )}
    </Banner>
  );
}

function NoticeText({
  due,
  current,
  method,
  kind,
}: {
  due: string;
  current: number;
  method: "bank_transfer" | "whatsapp";
  kind: "hold" | "rejected";
}) {
  const t = useTranslations("order.reservation");
  const left = useLeftText(due, current);
  const deadline = formatDateTime(new Date(due));

  if (!left) return method === "bank_transfer" ? t("overdue") : t(method, { deadline });
  if (kind === "rejected") return t.rich("rejected", { left, b: bold });
  return (
    <>
      {t(method, { deadline })} {t.rich("left", { left, b: bold })}
    </>
  );
}
