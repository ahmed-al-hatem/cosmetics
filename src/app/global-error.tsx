"use client";

import { defaultLocale, localeDir } from "@/config/site";
import messages from "../../messages/ar.json";
import "./globals.css";

/**
 * بيحل محل الـ root layout لما هو نفسه يفشل — فبرا NextIntlClientProvider،
 * والنص مباشرة من ar.json. ما منعرض تفاصيل الخطأ.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = messages.globalError;

  return (
    <html lang={defaultLocale} dir={localeDir(defaultLocale)}>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <main className="flex flex-col items-start gap-3 p-4">
          <h1 className="text-2xl leading-snug font-bold">{t.title}</h1>
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center rounded-md border px-4"
          >
            {t.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
