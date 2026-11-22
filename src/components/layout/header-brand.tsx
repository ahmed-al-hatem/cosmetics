"use client";

import { ArrowLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { useRouteTemplate } from "@/i18n/use-route-template";
import { cn } from "@/utils/cn";
import { INNER_PAGES } from "./nav-items";

/**
 * بداية الشريط الأخضر: اسم المتجر، أو بالصفحات الداخلية على الموبايل زر رجوع + عنوان الصفحة
 * (التصميم: "تفاصيل المنتج") — DESIGN.md §4. من md الاسم دايماً (الروابط بالهيدر).
 */
export function HeaderBrand({ storeName }: { storeName: string }) {
  // القالب نفسه بالسيرفر (ISR) والمتصفح — `useRouteTemplate` بيشرح ليش مش `usePathname`
  const pathname = useRouteTemplate() ?? "";
  const inner = INNER_PAGES[pathname as keyof typeof INNER_PAGES];

  return (
    <>
      {inner && <BackTitle titleKey={inner.title} fallback={inner.fallback} />}
      <Link
        href="/"
        className={cn(
          "min-h-11 items-center rounded-lg px-2 text-xl leading-snug font-bold",
          inner ? "hidden md:inline-flex" : "inline-flex",
        )}
      >
        {/* الاسم لاتيني (SAM Kozmetik) — LTR حتى ما تنقلب الكلمات */}
        <span dir="auto">{storeName}</span>
      </Link>
    </>
  );
}

function BackTitle({
  titleKey,
  fallback,
}: {
  titleKey: (typeof INNER_PAGES)[keyof typeof INNER_PAGES]["title"];
  fallback: (typeof INNER_PAGES)[keyof typeof INNER_PAGES]["fallback"];
}) {
  const t = useTranslations();
  const router = useRouter();

  function back() {
    // جاي من صفحة بالمتجر ← رجوع حقيقي (بيحفظ الفلاتر والتمرير)؛ رابط مباشر ← صفحة الأب
    const sameOrigin = document.referrer.startsWith(window.location.origin);
    if (sameOrigin && window.history.length > 1) router.back();
    else router.push(fallback);
  }

  return (
    <div className="flex min-w-0 items-center gap-1 md:hidden">
      <button
        type="button"
        onClick={back}
        aria-label={t("site.header.back")}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        {/* سهم اتجاهي: بينعكس بالعربي (rtl-ui §2) */}
        <ArrowLeftIcon
          className="size-[22px] rtl:-scale-x-100"
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>
      <p className="truncate text-base font-bold">{t(titleKey)}</p>
    </div>
  );
}
