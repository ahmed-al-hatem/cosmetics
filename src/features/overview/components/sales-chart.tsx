"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export type SalesBar = {
  day: string;
  /** اسم اليوم، أو «اليوم» لآخر واحد */
  label: string;
  amount: string;
  orders: number;
  /** ارتفاع العمود % من أعلى المحور */
  pct: number;
  isToday: boolean;
};

/**
 * المبيعات اليومية (canvas `A-Overview`): أعمدة CSS بدون مكتبة رسم، وزر «عرض كجدول».
 * قيمة العمود بتبين بالـ hover/focus، وقيمة اليوم دايماً. قارئ الشاشة بيسمع كل عمود بـ aria-label.
 */
export function SalesChart({
  title,
  subtitle,
  bars,
  axis,
}: {
  title: string;
  subtitle: string;
  bars: SalesBar[];
  /** [أعلى، النص، صفر] */
  axis: [string, string, string];
}) {
  const t = useTranslations("admin.home.sales");
  const [table, setTable] = useState(false);

  return (
    <section className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-border bg-card p-4 md:p-5 lg:flex-[2]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg leading-snug font-bold">{title}</h2>
          <p className="text-[13px] text-muted-foreground">{subtitle}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={table}
          onClick={() => setTable((v) => !v)}
        >
          {table ? t("showChart") : t("showTable")}
        </Button>
      </div>

      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-start text-[13px] text-muted-foreground">
              <th scope="col" className="py-2 text-start font-bold">
                {t("day")}
              </th>
              <th scope="col" className="py-2 text-end font-bold">
                {t("orders")}
              </th>
              <th scope="col" className="py-2 text-end font-bold">
                {t("amount")}
              </th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.day} className="border-b border-muted last:border-0">
                <th
                  scope="row"
                  className={cn("py-2 text-start", b.isToday ? "font-bold" : "font-normal")}
                >
                  {b.label}
                </th>
                <td className="py-2 text-end tabular-nums">{b.orders}</td>
                <td className="py-2 text-end font-bold whitespace-nowrap tabular-nums">
                  {b.amount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        // pt-6: مكان لقيمة العمود الأعلى فوق الرسم
        <div className="flex gap-2.5 pt-6">
          <div
            aria-hidden="true"
            dir="ltr"
            className="flex h-48 flex-col justify-between text-end text-xs text-muted-foreground tabular-nums md:h-52"
          >
            {axis.map((v, i) => (
              <span key={i}>{v}</span>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <ul
              aria-label={t("chartLabel")}
              className="relative flex h-48 items-end justify-around gap-0.5 border-b border-input bg-[linear-gradient(var(--color-muted),var(--color-muted))_0_0/100%_1px_no-repeat,linear-gradient(var(--color-muted),var(--color-muted))_0_50%/100%_1px_no-repeat] md:h-52"
            >
              {bars.map((b) => (
                <li
                  key={b.day}
                  tabIndex={0}
                  aria-label={t("bar", { day: b.label, amount: b.amount, orders: b.orders })}
                  className="group relative flex h-full max-w-18 flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "w-3/5 max-w-9 rounded-t-sm transition-colors group-hover:bg-primary-hover group-focus-visible:bg-primary-hover",
                      b.isToday ? "bg-primary" : "bg-primary/50",
                    )}
                    style={{ height: `${b.pct}%` }}
                  />
                  <span
                    aria-hidden="true"
                    dir="ltr"
                    className={cn(
                      "pointer-events-none absolute z-10 rounded-md bg-foreground px-2 py-0.5 text-xs font-bold whitespace-nowrap text-background tabular-nums",
                      b.isToday
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                    )}
                    style={{ bottom: `calc(${b.pct}% + 6px)` }}
                  >
                    {b.amount}
                  </span>
                </li>
              ))}
            </ul>
            <div
              aria-hidden="true"
              className="flex justify-around gap-0.5 text-xs text-muted-foreground"
            >
              {bars.map((b) => (
                <span
                  key={b.day}
                  className={cn("max-w-18 flex-1 truncate text-center", b.isToday && "font-bold")}
                >
                  {b.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
