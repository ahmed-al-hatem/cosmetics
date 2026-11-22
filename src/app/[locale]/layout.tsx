import type { ReactNode } from "react";
import type { Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { localeDir } from "@/config/site";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";
import "../globals.css";

// DESIGN.md §3 — next/font بينزّل الخط وقت الـ build وبيقدّمه من نفس الدومين (CSP font-src 'self')
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-arabic",
});

// المتجر فاتح بس (ما في ثيم غامق بـ DESIGN.md). بدون هالإعلان متصفحات متل Mi Browser و Chrome
// (Auto Dark Mode) بتغمّق الصفحة لحالها. ثابت (بدون params) ← الصفحات بتضل ●
export const viewport: Viewport = {
  colorScheme: "only light",
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await initLocale(params);

  return (
    <html lang={locale} dir={localeDir(locale)} className={plexArabic.variable}>
      {/* إضافات المتصفح (ColorZilla...) بتضيف خصائص على <body> قبل الـ hydration — على body بس، مش html */}
      <body
        suppressHydrationWarning
        className="min-h-dvh bg-background text-foreground antialiased"
      >
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
