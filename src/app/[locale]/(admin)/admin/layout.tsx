import type { ReactNode } from "react";
import type { Metadata } from "next";
import { initLocale } from "@/i18n/locale";
import { requireAdminPage } from "@/features/auth/server/guard";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** كل صفحات اللوحة تحت هالـ layout — الصلاحية من الـ DB (requireAdminPage)، مش من الكوكي بس */
export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  await initLocale(params);
  await requireAdminPage();
  return children;
}
