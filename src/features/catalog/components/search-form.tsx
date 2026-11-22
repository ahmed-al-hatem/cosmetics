import { SearchIcon } from "lucide-react";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { SEARCH_QUERY_MAX } from "../search";

/**
 * مربع البحث — form GET عادي لـ `/search?q=` (بيشتغل بدون JS). الرئيسية وصفحة النتائج.
 * `action` نص لأنه form HTML: `getPathname` بيرجّع المسار حسب اللغة.
 */
export async function SearchForm({
  locale,
  id,
  defaultValue,
  autoFocus,
  className,
}: {
  locale: Locale;
  id: string;
  defaultValue?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const t = await getTranslations("home.search");
  return (
    <form
      role="search"
      action={getPathname({ locale, href: "/search" })}
      className={cn("relative", className)}
    >
      <label htmlFor={id} className="sr-only">
        {t("label")}
      </label>
      <input
        id={id}
        type="search"
        name="q"
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        maxLength={SEARCH_QUERY_MAX}
        enterKeyHint="search"
        // بدون dir="auto": الحقل الفاضي كان ينقرا LTR ← النص يبلّش من اليسار، والـ padding
        // (pe) ينقلب لليمين والزر (end، اتجاه الصفحة) يضل يسار فوق النص. اتجاه الصفحة بيكفي —
        // اسم ماركة لاتيني بينعرض صح جوّا سطر RTL
        placeholder={t("placeholder")}
        className="h-12 w-full rounded-full border border-input bg-background ps-4 pe-[52px] text-base placeholder:text-muted-foreground focus-visible:border-ring"
      />
      <button
        type="submit"
        aria-label={t("submit")}
        className="absolute end-0.5 top-0.5 flex size-11 cursor-pointer items-center justify-center rounded-full text-primary hover:bg-accent"
      >
        <SearchIcon className="size-[22px]" strokeWidth={2} aria-hidden="true" />
      </button>
    </form>
  );
}
