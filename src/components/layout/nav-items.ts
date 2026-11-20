import {
  HouseIcon,
  LayoutGridIcon,
  PackageIcon,
  ShoppingCartIcon,
  type LucideIcon,
} from "lucide-react";
import type { AppPathname } from "@/i18n/routing";

/** مفاتيح النصوص تحت `site.nav` */
export type NavKey = "home" | "categories" | "cart" | "orders";

export type NavItem = {
  key: NavKey;
  href: "/" | "/products" | "/cart" | "/track";
  icon: LucideIcon;
  /** مسارات داخلية (قوالب usePathname) بتخلي التبويب نشط */
  activeOn: readonly AppPathname[];
};

/** تبويبات المتجر بالترتيب — شريط التبويبات (موبايل) وروابط الهيدر (سطح المكتب) */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: "home", href: "/", icon: HouseIcon, activeOn: ["/"] },
  {
    key: "categories",
    href: "/products",
    icon: LayoutGridIcon,
    activeOn: ["/products", "/[category]", "/[category]/[subcategory]"],
  },
  { key: "cart", href: "/cart", icon: ShoppingCartIcon, activeOn: ["/cart"] },
  { key: "orders", href: "/track", icon: PackageIcon, activeOn: ["/track", "/order/[token]"] },
];

/**
 * صفحات فيها شريط شراء ثابت أسفل الشاشة بدل التبويبات (DESIGN.md §4).
 * قوالب المسارات الداخلية كما يرجعها `usePathname` من `@/i18n/navigation`.
 */
export const PATHS_WITHOUT_TABS: readonly AppPathname[] = [
  "/products/[slug]",
  "/cart",
  "/checkout",
];

/**
 * صفحات داخلية: على الموبايل الشريط الأخضر بيعرض زر رجوع + عنوان بدل اسم المتجر (DESIGN.md §4).
 * `fallback`: وين بيودّي "رجوع" إذا الزائر وصل للصفحة برابط مباشر.
 */
export const INNER_PAGES = {
  "/products/[slug]": { title: "catalog.product.headerTitle", fallback: "/products" },
  "/cart": { title: "cart.headerTitle", fallback: "/products" },
  "/checkout": { title: "checkout.headerTitle", fallback: "/cart" },
  "/order/[token]": { title: "order.headerTitle", fallback: "/" },
  "/track": { title: "track.headerTitle", fallback: "/" },
  "/account": { title: "account.headerTitle", fallback: "/" },
} as const satisfies Partial<
  Record<AppPathname, { title: string; fallback: "/" | "/products" | "/cart" }>
>;

export function isNavActive(item: NavItem, pathname: string): boolean {
  return (item.activeOn as readonly string[]).includes(pathname);
}

export function hidesTabs(pathname: string): boolean {
  return (PATHS_WITHOUT_TABS as readonly string[]).includes(pathname);
}
