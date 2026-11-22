"use client";

import { useTranslations } from "next-intl";
import {
  LayoutDashboardIcon,
  PackageIcon,
  SettingsIcon,
  ShoppingBagIcon,
  WarehouseIcon,
  type LucideIcon,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

/**
 * أقسام اللوحة — القائمة الجانبية (سطح المكتب) والتبويبات السفلية (موبايل) من نفس القائمة.
 * التصنيفات والماركات تحت «المنتجات» (`CatalogNav`).
 */
type AdminNavItem = {
  key: "overview" | "orders" | "products" | "inventory" | "settings";
  href: "/admin" | "/admin/orders" | "/admin/products" | "/admin/inventory" | "/admin/settings";
  icon: LucideIcon;
  /** مسارات تانية تابعة للقسم (التصنيفات والماركات تحت «المنتجات») */
  also?: readonly string[];
};

const ITEMS: readonly AdminNavItem[] = [
  { key: "overview", href: "/admin", icon: LayoutDashboardIcon },
  { key: "orders", href: "/admin/orders", icon: PackageIcon },
  {
    key: "products",
    href: "/admin/products",
    icon: ShoppingBagIcon,
    also: ["/admin/categories", "/admin/brands"],
  },
  { key: "inventory", href: "/admin/inventory", icon: WarehouseIcon },
  // صفحات المحتوى تبويب بالإعدادات (`SettingsNav`)
  { key: "settings", href: "/admin/settings", icon: SettingsIcon, also: ["/admin/pages"] },
];

/** الشارات: طلبات بتحتاج إجراء، وأحجام بحد تنبيه المخزون */
export type AdminNavBadges = { orders: number; inventory: number };

function badgeOf(item: AdminNavItem, badges: AdminNavBadges) {
  if (item.key === "orders") return { n: badges.orders, label: "badgeLabel" } as const;
  if (item.key === "inventory") return { n: badges.inventory, label: "lowBadgeLabel" } as const;
  return null;
}

function isActive(item: AdminNavItem, pathname: string) {
  if (item.href === "/admin") return pathname === "/admin";
  return [item.href, ...(item.also ?? [])].some((href) => pathname.startsWith(href));
}

/** صفحة تفاصيل (طلب، فورم منتج): بدون تبويبات سفلية، الشريط السفلي للإجراءات */
const isDetailPage = (pathname: string) =>
  /^\/admin\/(orders|products|pages)\/[^/]+/.test(pathname);

export function AdminSidebarNav({ badges }: { badges: AdminNavBadges }) {
  const t = useTranslations("admin.shell");
  const pathname = usePathname();

  return (
    <nav aria-label={t("navLabel")}>
      <ul className="flex flex-col gap-1">
        {ITEMS.map((item) => {
          const active = isActive(item, pathname);
          const Icon = item.icon;
          const badge = badgeOf(item, badges);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-11 items-center gap-2.5 rounded-lg px-3 text-[15px] text-primary-foreground transition-colors hover:bg-white/10",
                  active && "bg-white/18 font-bold",
                )}
              >
                <Icon className="size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span className="flex-1">{t(`nav.${item.key}`)}</span>
                {badge && badge.n > 0 && (
                  <span
                    className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-background px-1.5 text-xs font-bold text-foreground tabular-nums"
                    aria-label={t(badge.label, { count: badge.n })}
                  >
                    {badge.n}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AdminBottomTabs({ badges }: { badges: AdminNavBadges }) {
  const t = useTranslations("admin.shell");
  const pathname = usePathname();

  if (isDetailPage(pathname)) return null;

  return (
    <>
      <div aria-hidden="true" className="h-16 md:hidden" />
      <nav
        aria-label={t("navLabel")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/94 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className="flex h-16">
          {ITEMS.map((item) => {
            const active = isActive(item, pathname);
            const Icon = item.icon;
            const badge = badgeOf(item, badges);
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
                  {t(`nav.${item.key}`)}
                  {badge && badge.n > 0 && (
                    <span
                      className="absolute start-1/2 top-1 ms-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-sale-flag px-1 text-[11px] font-bold text-white tabular-nums"
                      aria-label={t(badge.label, { count: badge.n })}
                    >
                      {badge.n}
                    </span>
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
