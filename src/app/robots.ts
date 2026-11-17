import type { MetadataRoute } from "next";
import { clientEnv } from "@/config/env";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/** صفحات الوظائف (noindex أصلاً) — ما في داعي جوجل يزحف عليها */
const PRIVATE = ["/cart", "/checkout", "/track", "/account", "/login", "/admin"] as const;

export default function robots(): MetadataRoute.Robots {
  const site = clientEnv.NEXT_PUBLIC_SITE_URL;
  const disallow = new Set(["/api/"]);
  for (const locale of routing.locales) {
    for (const pathname of PRIVATE) disallow.add(getPathname({ locale, href: pathname }));
    // `/order/<token>` — البادئة بس
    disallow.add(
      getPathname({ locale, href: { pathname: "/order/[token]", params: { token: "x" } } }).replace(
        /x$/,
        "",
      ),
    );
  }

  return {
    rules: { userAgent: "*", allow: "/", disallow: [...disallow] },
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}
