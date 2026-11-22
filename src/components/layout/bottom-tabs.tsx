"use client";

import { useTranslations } from "next-intl";
import { CartBadge } from "@/features/cart/components/cart-badge";
import { Link } from "@/i18n/navigation";
import { useRouteTemplate } from "@/i18n/use-route-template";
import { cn } from "@/utils/cn";
import { NAV_ITEMS, hidesTabs, isNavActive } from "./nav-items";

/**
 * شريط التبويبات السفلي (موبايل فقط) — DESIGN.md §4. مخفي من `md` (الروابط بتنتقل للهيدر)
 * وبالصفحات اللي إلها شريط شراء ثابت (`PATHS_WITHOUT_TABS`).
 */
export function BottomTabs() {
  const t = useTranslations("site.nav");
  // القالب نفسه بالسيرفر (ISR) والمتصفح — `useRouteTemplate` بيشرح ليش مش `usePathname`
  const pathname = useRouteTemplate() ?? "";

  if (hidesTabs(pathname)) return null;

  return (
    <>
      {/* مساحة بآخر الصفحة بقد الشريط حتى ما يغطّي الفوتر */}
      <div aria-hidden="true" className="h-16 md:hidden" />
      <nav
        aria-label={t("label")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className="flex h-16">
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item, pathname);
            const Icon = item.icon;
            return (
              <li key={item.key} className="flex min-w-0 flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex flex-1 flex-col items-center justify-center gap-0.5 text-xs transition-colors",
                    active ? "font-bold text-primary" : "text-foreground-soft",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-[30px] w-[52px] items-center justify-center rounded-full transition-colors duration-200",
                      active && "bg-accent",
                    )}
                  >
                    <Icon className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  {t(item.key)}
                  {item.key === "cart" && (
                    <CartBadge
                      tone="alert"
                      className="absolute start-1/2 top-1 ms-1.5 h-[18px] min-w-[18px] text-[11px]"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
