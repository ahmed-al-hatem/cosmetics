import type { Locale } from "next-intl";
import { clientEnv } from "@/config/env";
import { getPathname } from "./navigation";

/** href داخلي (مسار ثابت أو `{ pathname, params }`) — مقبول بـ `Link` و `router.push` و `getPathname` */
export type AppHref = Parameters<typeof getPathname>[0]["href"];

/**
 * رابط مطلق لصفحة داخلية (canonical، hreflang، sitemap، JSON-LD `url`) —
 * `NEXT_PUBLIC_SITE_URL` + المسار المترجم من `getPathname`. ممنوع تركيب المسار باليد.
 */
export function absoluteUrl(locale: Locale, href: AppHref): string {
  return clientEnv.NEXT_PUBLIC_SITE_URL + getPathname({ locale, href });
}
