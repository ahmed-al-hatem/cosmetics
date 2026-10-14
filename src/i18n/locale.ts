import { notFound } from "next/navigation";
import { hasLocale, type Locale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { routing } from "./routing";

/**
 * لكل layout/page تحت `[locale]`: بيتحقق من اللغة (غلط ← 404) وبيعمل `setRequestLocale`
 * — بدونها next-intl بيقرأ الـ headers والصفحة بتصير dynamic.
 */
export async function initLocale(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  return locale;
}
