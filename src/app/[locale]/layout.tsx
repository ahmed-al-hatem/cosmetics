import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { localeDir } from "@/config/site";
import { initLocale } from "@/i18n/locale";
import { routing } from "@/i18n/routing";
import "../globals.css";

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
    <html lang={locale} dir={localeDir(locale)}>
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
