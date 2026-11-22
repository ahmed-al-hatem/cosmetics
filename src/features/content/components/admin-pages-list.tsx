import { getTranslations } from "next-intl/server";
import { FileTextIcon, PlusIcon } from "lucide-react";
import { EmptyState } from "@/components/states/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime } from "@/utils/format";
import type { PageStatus } from "../pages";
import type { AdminPageRow } from "../server/pages";

export const PAGE_TABS = ["all", "published", "draft", "disabled"] as const;
export type PageTab = (typeof PAGE_TABS)[number];

export const PAGE_STATUS_TONE = {
  published: "success",
  draft: "outline",
  disabled: "muted",
} as const satisfies Record<PageStatus, "success" | "outline" | "muted">;

/**
 * قائمة صفحات المحتوى (`/admin/pages`) — Server component. العدد صغير، فما في صفحات؛ تبويبات
 * الحالة بالرابط (`?status=`). صفحات النظام (القانونية) أولاً.
 */
export async function AdminPagesList({ pages, tab }: { pages: AdminPageRow[]; tab: PageTab }) {
  const t = await getTranslations("admin.pages");
  const count = (s: PageTab) =>
    s === "all" ? pages.length : pages.filter((p) => p.status === s).length;
  const shown = tab === "all" ? pages : pages.filter((p) => p.status === tab);

  return (
    <div className="flex flex-col gap-3 px-3 py-3 md:max-w-3xl md:gap-4 md:px-6 md:py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label={t("tabsLabel")} className="max-w-full overflow-x-auto">
          <ul className="flex w-fit gap-1 rounded-full bg-muted p-1">
            {PAGE_TABS.map((s) => {
              const on = s === tab;
              return (
                <li key={s}>
                  <Link
                    href={
                      s === "all"
                        ? "/admin/pages"
                        : { pathname: "/admin/pages", query: { status: s } }
                    }
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex h-10 items-center gap-1.5 rounded-full px-3.5 text-sm whitespace-nowrap transition-colors",
                      on
                        ? "bg-background font-bold text-foreground shadow-sm"
                        : "text-foreground-soft hover:text-foreground",
                    )}
                  >
                    {t(`tabs.${s}`)}
                    <span className="text-xs text-muted-foreground tabular-nums">{count(s)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <Link href="/admin/pages/new" className={buttonVariants({ size: "default" })}>
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("new")}
        </Link>
      </div>

      {shown.length === 0 ? (
        <section className="rounded-xl border border-border bg-card">
          <EmptyState icon={FileTextIcon} title={t("empty.title")} description={t("empty.body")} />
        </section>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {shown.map((page) => (
            <li key={page.id}>
              <Link
                href={{ pathname: "/admin/pages/[id]", params: { id: String(page.id) } }}
                className="flex min-h-16 flex-col gap-1 p-3 transition-colors hover:bg-muted/60"
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[15px] leading-snug font-bold">{page.title}</span>
                  <Badge variant={PAGE_STATUS_TONE[page.status]}>
                    {t(`status.${page.status}`)}
                  </Badge>
                  {page.hasDraft && <Badge variant="warning">{t("hasDraft")}</Badge>}
                  {page.isLegal && <Badge variant="outline">{t("system")}</Badge>}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {page.updatedByName
                    ? t("updatedBy", {
                        when: formatDateTime(page.updatedAt),
                        name: page.updatedByName,
                      })
                    : t("updatedAt", { when: formatDateTime(page.updatedAt) })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
