"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useRouteTemplate } from "@/i18n/use-route-template";
import { cn } from "@/utils/cn";
import { NAV_ITEMS, isNavActive } from "./nav-items";

/** روابط التبويبات داخل شريط الهيدر — سطح المكتب فقط (`md` وفوق). السلة لها أيقونتها بالطرف */
export function HeaderNav() {
  const t = useTranslations("site.nav");
  // القالب نفسه بالسيرفر (ISR) والمتصفح — `useRouteTemplate` بيشرح ليش مش `usePathname`
  const pathname = useRouteTemplate() ?? "";

  return (
    <nav aria-label={t("label")} className="hidden md:block">
      <ul className="flex items-center gap-1">
        {NAV_ITEMS.filter((item) => item.key !== "cart").map((item) => {
          const active = isNavActive(item, pathname);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-11 items-center rounded-full px-4 text-sm transition-colors hover:bg-white/10",
                  active ? "bg-white/15 font-bold" : "font-medium",
                )}
              >
                {t(item.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
