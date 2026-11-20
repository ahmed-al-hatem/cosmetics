import type { ComponentProps, ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ChevronLeftIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";

type Href = ComponentProps<typeof Link>["href"];

/**
 * عنوان صفحة اللوحة. موبايل: الشريط الأخضر الثابت فوق (canvas `AdminMobile`) مع رجوع اختياري.
 * سطح المكتب: h1 عادي بأول المحتوى. `aside` (شارة الحالة مثلاً) بتظهر جنب العنوان.
 */
export async function AdminPageHeader({
  title,
  backHref,
  aside,
}: {
  title: ReactNode;
  backHref?: Href;
  aside?: ReactNode;
}) {
  const t = await getTranslations("admin.shell");

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-1 bg-primary px-2 text-primary-foreground md:static md:h-auto md:bg-transparent md:px-6 md:pt-6 md:text-foreground">
      {backHref && (
        <Link
          href={backHref}
          aria-label={t("back")}
          className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10 md:-ms-2 md:hover:bg-muted"
        >
          <ChevronLeftIcon
            className="size-[22px] rtl:-scale-x-100"
            strokeWidth={2}
            aria-hidden="true"
          />
        </Link>
      )}
      <h1
        className={
          backHref
            ? "min-w-0 truncate text-lg leading-snug font-bold md:text-2xl"
            : "min-w-0 truncate ps-2.5 text-lg leading-snug font-bold md:ps-0 md:text-2xl"
        }
      >
        {title}
      </h1>
      {aside && (
        <div className="ms-auto flex shrink-0 items-center gap-2 pe-2 md:pe-0">{aside}</div>
      )}
    </header>
  );
}
