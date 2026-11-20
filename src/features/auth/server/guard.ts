import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { auth } from "@/lib/auth";
import { getPathname, redirect } from "@/i18n/navigation";
import { AuthError } from "@/features/auth/errors";
import { isActiveAdmin } from "@/features/auth/roles";

/**
 * الـ DAL تبع الصلاحيات — كل صفحة وكل action باللوحة بيتحقق من هون.
 * proxy.ts بيشوف وجود الكوكي بس (UX)، الأمان هون.
 */

export type Session = typeof auth.$Infer.Session;
export type AdminUser = { id: string; email: string; name: string };

/** الجلسة من Better Auth (من الـ DB) — مرة وحدة لكل request */
export const getSession = cache(async (): Promise<Session | null> => {
  return auth.api.getSession({ headers: await headers() });
});

/** للـ server actions: بيرمي AuthError (بيوصل كـ ActionResult عبر toActionResult) */
export async function requireAdmin(): Promise<AdminUser> {
  const session = await getSession();
  if (!session) throw new AuthError("UNAUTHORIZED");
  if (!isActiveAdmin(session.user)) throw new AuthError("FORBIDDEN");
  const { id, email, name } = session.user;
  return { id, email, name };
}

export type SignedInUser = { id: string; email: string; name: string };

/** للـ server actions تبع الزبون (الحساب): بدون جلسة ← AuthError UNAUTHORIZED */
export async function requireUser(): Promise<SignedInUser> {
  const session = await getSession();
  if (!session) throw new AuthError("UNAUTHORIZED");
  const { id, email, name } = session.user;
  return { id, email, name };
}

/** لصفحات الزبون (`/account`): بدون جلسة ← /login?next=<الصفحة> */
export async function requireUserPage(href: "/account"): Promise<SignedInUser> {
  const session = await getSession();
  if (!session) {
    const locale = await getLocale();
    const next = getPathname({ href, locale });
    return redirect({ href: { pathname: "/login", query: { next } }, locale });
  }
  const { id, email, name } = session.user;
  return { id, email, name };
}

/**
 * للصفحات والـ layouts: بدون جلسة ← /login?next=/admin، وغير الأدمن (أو المحظور) ← 404
 * (ما منكشف إنه في لوحة).
 */
export async function requireAdminPage(): Promise<AdminUser> {
  const session = await getSession();
  if (!session) {
    const locale = await getLocale();
    const next = getPathname({ href: "/admin", locale });
    return redirect({ href: { pathname: "/login", query: { next } }, locale });
  }
  if (!isActiveAdmin(session.user)) notFound();
  const { id, email, name } = session.user;
  return { id, email, name };
}
