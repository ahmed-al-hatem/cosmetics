"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";

const subscribeNever = () => () => {};
const readNext = () => new URLSearchParams(window.location.search).get("next");

/**
 * رابط بين الدخول والتسجيل بيحمل `?next=` معه (مثلاً من الـ checkout) — بيتقرا بالمتصفح حتى
 * الصفحات تضل ●. القيمة بتتفحص بـ `safeNextPath` وقت الاستعمال، مش هون.
 */
export function KeepNextLink({
  href,
  className,
  children,
}: {
  href: "/login" | "/register";
  className?: string;
  children: ReactNode;
}) {
  const next = useSyncExternalStore(subscribeNever, readNext, () => null);
  return (
    <Link href={next ? { pathname: href, query: { next } } : href} className={className}>
      {children}
    </Link>
  );
}
