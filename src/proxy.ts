import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import {
  COUNTRY_COOKIE,
  countryFromHeaders,
  CURRENCY_COOKIE,
  CURRENCY_COOKIE_MAX_AGE,
} from "@/utils/currency";

const intl = createMiddleware(routing);

// /admin أو /tr/admin/... (اللغة الافتراضية بدون prefix)
const ADMIN_PATH = new RegExp(`^(/(${routing.locales.join("|")}))?/admin(/|$)`);

/**
 * تحويل سريع لـ /admin لصفحة الدخول إذا ما في كوكي جلسة — تجربة استخدام بس، **مش أمان**:
 * الكوكي ممكن تكون منتهية أو مزوّرة. الصلاحية بتتحقق بالسيرفر (`requireAdmin`) بكل صفحة و action.
 */
export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const admin = ADMIN_PATH.exec(pathname);
  if (admin && !getSessionCookie(request)) {
    // نفس prefix اللغة (إذا في) — مسار الدخول ASCII بكل اللغات
    const url = new URL(`${admin[1] ?? ""}${routing.pathnames["/login"]}`, request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  const response = intl(request);
  rememberCountry(request, response);
  return response;
}

/**
 * بلد الزائر بكوكي (مرة وحدة) — عملة العرض الافتراضية بالمتصفح (`@/utils/currency`): الصفحات
 * ● فالسيرفر ما بيقدر يقرّر. بدون هيدر CDN (dev، VPS بدون Cloudflare) ما في كوكي ← ₺.
 * مش httpOnly: سكربت العملة بيقراها. ما بتحمل شي حساس (البلد بس).
 */
function rememberCountry(request: NextRequest, response: NextResponse) {
  if (request.cookies.has(COUNTRY_COOKIE) || request.cookies.has(CURRENCY_COOKIE)) return;
  const country = countryFromHeaders(request.headers);
  if (!country) return;
  response.cookies.set(COUNTRY_COOKIE, country, {
    path: "/",
    maxAge: CURRENCY_COOKIE_MAX_AGE,
    sameSite: "lax",
  });
}

export const config = {
  // كل شي إلا الـ API وملفات Next الداخلية والملفات الثابتة (فيها نقطة)
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
