"use client";

import { useTranslations } from "next-intl";

// ما منعرض error.message ولا digest للزبون — التفاصيل بلوغ السيرفر بس
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errorPage");

  return (
    <main className="flex flex-col items-start gap-3 p-4">
      <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
      <button
        type="button"
        onClick={reset}
        className="inline-flex min-h-11 items-center rounded-md border px-4"
      >
        {t("retry")}
      </button>
    </main>
  );
}
