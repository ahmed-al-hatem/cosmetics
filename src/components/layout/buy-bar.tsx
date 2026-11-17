"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/utils/cn";

/**
 * شريط الشراء (صفحة المنتج، السلة): ثابت أسفل الشاشة على الموبايل (بدل التبويبات — DESIGN.md §4)،
 * وجوا العمود من lg. ارتفاعه بـ `--buy-bar-h` على `<html>`: الـ layout بيترك مساحته تحت الفوتر،
 * والـ toast بيطلع فوقه (`components/ui/sonner.tsx`).
 */
export function BuyBar({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      const fixed = getComputedStyle(el).position === "fixed";
      root.style.setProperty("--buy-bar-h", `${fixed ? el.offsetHeight : 0}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--buy-bar-h");
    };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-2.5 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-buy-bar md:px-4 lg:static lg:z-auto lg:border-0 lg:p-0 lg:shadow-none",
        className,
      )}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2">{children}</div>
    </div>
  );
}
