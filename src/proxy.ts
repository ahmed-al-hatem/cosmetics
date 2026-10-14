import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";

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

  return intl(request);
}

export const config = {
  // كل شي إلا الـ API وملفات Next الداخلية والملفات الثابتة (فيها نقطة)
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
