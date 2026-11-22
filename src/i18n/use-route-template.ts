"use client";

// المسار الخام من Next مسموح هون بس (ESLint بيمنعه برا @/i18n/navigation) — الشرح تحت
// eslint-disable-next-line no-restricted-imports
import { usePathname } from "next/navigation";
import { routeTemplate } from "./route-template";
import type { AppPathname } from "./routing";

/**
 * قالب الصفحة الحالية (`"/products/[slug]"`) — نفسه بالسيرفر والمتصفح. للمقارنة بالقوالب
 * (الهيدر، التبويبات)، مش `usePathname()` تبع `@/i18n/navigation`: وقت توليد صفحة ISR بيوصل
 * next-intl المسار الداخلي (`/ar/products/omega-3`)، ما بيطابقه مع المترجم (`/منتجات/[slug]`)،
 * وبيرجع أول قالب عام بيناسب (`"/[category]/[subcategory]"`) ← HTML غير اللي بيرسمه المتصفح
 * (React #418). المسار الخام + `routeTemplate` بيعطوا نفس الجواب بالحالتين.
 */
export function useRouteTemplate(): AppPathname | null {
  return routeTemplate(usePathname());
}
