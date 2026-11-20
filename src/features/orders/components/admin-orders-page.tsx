import { getTranslations } from "next-intl/server";
import { ChevronLeftIcon, InboxIcon } from "lucide-react";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import {
  ADMIN_ORDER_TABS,
  ADMIN_ORDERS_PAGE_SIZE,
  adminOrdersHref,
  type AdminOrdersQuery,
} from "@/features/orders/admin";
import { formatOrderNumber } from "@/features/orders/order-view";
import type { AdminOrderRow, AdminOrdersList } from "@/features/orders/server/admin-orders";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime, formatPhone, formatTry } from "@/utils/format";
import { AdminOrdersFilters } from "./admin-orders-filters";
import { dueCell, statusBadge } from "./admin-format";

/**
 * قائمة الطلبات (canvas `A-Orders` / `M-Orders`): تبويبات الحالة بعدّاداتها، البحث وفلتر الدفع،
 * جدول على سطح المكتب وكروت على الموبايل، و 25 طلباً بالصفحة. كل الفلاتر بالرابط.
 */
export async function AdminOrdersPage({
  query,
  list,
  now,
}: {
  query: AdminOrdersQuery;
  list: AdminOrdersList;
  now: Date;
}) {
  const t = await getTranslations("admin.orders");
  const tAll = await getTranslations();
  const tr = tAll as unknown as (key: string, values?: Record<string, string | number>) => string;
  const filtered = query.q !== "" || query.pay !== "all" || query.tab !== "all";

  return (
    <div className="flex flex-col gap-3 py-3 md:gap-4 md:px-6 md:py-4">
      <div className="px-3 md:px-0">
        <AdminOrdersFilters query={query} />
      </div>

      <nav
        aria-label={t("tabs.label")}
        className="[scrollbar-width:none] overflow-x-auto px-3 md:px-0"
      >
        <ul className="flex gap-2 md:flex-wrap">
          {ADMIN_ORDER_TABS.map((tab) => {
            const on = query.tab === tab;
            return (
              <li key={tab} className="shrink-0">
                <Link
                  href={{
                    pathname: "/admin/orders",
                    query: adminOrdersHref({ ...query, tab, page: 1 }),
                  }}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                    on
                      ? "border-primary bg-accent font-bold"
                      : "border-input bg-background hover:bg-muted",
                  )}
                >
                  {tab === "all" ? t("tabs.all") : tAll(`admin.status.${tab}`)}
                  <span className="min-w-[22px] rounded-full border border-border bg-background px-1.5 text-center text-xs font-bold tabular-nums">
                    {list.tabCounts[tab]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {list.rows.length === 0 ? (
        <section className="mx-3 rounded-xl border border-border bg-card md:mx-0">
          {filtered ? (
            <EmptyState
              icon={InboxIcon}
              title={t("empty.title")}
              description={t("empty.body")}
              action={
                <Button asChild variant="neutral" size="default">
                  <Link href="/admin/orders">{t("empty.clear")}</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={InboxIcon}
              title={t("empty.none")}
              description={t("empty.noneBody")}
            />
          )}
        </section>
      ) : (
        <>
          {/* موبايل: كروت */}
          <ul className="flex flex-col gap-2.5 px-3 md:hidden">
            {list.rows.map((row) => (
              <li key={row.id}>
                <OrderCard row={row} t={tr} now={now} />
              </li>
            ))}
          </ul>

          {/* سطح المكتب: جدول */}
          <section className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
            <table className="w-full text-sm" aria-label={t("table.label")}>
              <thead className="bg-muted/60 text-xs font-bold text-muted-foreground">
                <tr className="border-b border-admin-canvas">
                  {(
                    ["number", "customer", "total", "payment", "status", "due", "date"] as const
                  ).map((col) => (
                    <th key={col} scope="col" className="px-4 py-3 text-start font-bold">
                      {t(`table.${col}`)}
                    </th>
                  ))}
                  <th scope="col" className="w-8">
                    <span className="sr-only">{t("table.number")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((row) => (
                  <OrderTableRow key={row.id} row={row} t={tr} now={now} />
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      <Pagination query={query} list={list} />
    </div>
  );
}

type T = (key: string, values?: Record<string, string | number>) => string;

function orderHref(row: AdminOrderRow) {
  return {
    pathname: "/admin/orders/[number]" as const,
    params: { number: String(row.orderNumber) },
  };
}

function OrderTableRow({ row, t, now }: { row: AdminOrderRow; t: T; now: Date }) {
  const badge = statusBadge(t, row);
  const due = dueCell(t, row, now);
  return (
    <tr className="relative border-b border-admin-canvas last:border-b-0 hover:bg-muted/70">
      <td className="px-4 py-3 font-bold">
        {/* الرابط بيغطّي السطر كله (after:absolute) — سطر واحد قابل للنقر بدون JS */}
        <Link
          href={orderHref(row)}
          className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
        >
          <span dir="ltr">{formatOrderNumber(row.orderNumber)}</span>
        </Link>
      </td>
      <td className="px-4 py-3">
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate">
            {row.customerName}
          </span>
          <span dir="ltr" className="self-start text-xs text-muted-foreground">
            {formatPhone(row.customerPhone)}
          </span>
        </span>
      </td>
      <td className="px-4 py-3 font-bold whitespace-nowrap">{formatTry(row.totalTry)}</td>
      <td className="px-4 py-3">{t(`admin.payment.${row.paymentMethod}`)}</td>
      <td className="px-4 py-3">
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
            badge.tone,
          )}
        >
          {badge.label}
        </span>
      </td>
      <td className={cn("px-4 py-3", due?.urgent && "font-bold text-error-foreground")}>
        {due?.text ?? t("admin.orders.due.none")}
      </td>
      <td className="px-4 py-3 text-muted-foreground">{formatDateTime(row.createdAt)}</td>
      <td className="pe-4">
        <ChevronLeftIcon className="size-4 rtl:-scale-x-100" strokeWidth={2} aria-hidden="true" />
      </td>
    </tr>
  );
}

function OrderCard({ row, t, now }: { row: AdminOrderRow; t: T; now: Date }) {
  const badge = statusBadge(t, row);
  const due = dueCell(t, row, now);
  const showDue = due && row.paymentStatus !== "submitted" && row.paymentDueAt;
  return (
    <Link
      href={orderHref(row)}
      className="flex flex-col gap-2 rounded-xl border border-border bg-card px-3.5 py-3 transition-colors active:bg-muted"
    >
      <span className="flex items-center justify-between gap-2">
        <span dir="ltr" className="text-base font-bold">
          {formatOrderNumber(row.orderNumber)}
        </span>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
            badge.tone,
          )}
        >
          {badge.label}
        </span>
      </span>
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate">
          <span dir="auto">{row.customerName}</span> · {t(`admin.payment.${row.paymentMethod}`)}
        </span>
        <span className="text-base font-bold whitespace-nowrap">{formatTry(row.totalTry)}</span>
      </span>
      <span className="flex items-center justify-between gap-2 text-[13px]">
        <span className="text-muted-foreground">{formatDateTime(row.createdAt)}</span>
        {showDue && (
          <span
            className={cn(
              "font-bold",
              due.urgent ? "text-error-foreground" : "text-warning-foreground",
            )}
          >
            {due.overdue ? due.text : t("admin.orders.due.mobile", { left: due.text })}
          </span>
        )}
      </span>
    </Link>
  );
}

async function Pagination({ query, list }: { query: AdminOrdersQuery; list: AdminOrdersList }) {
  const t = await getTranslations("admin.orders");
  const shown = list.rows.length;
  if (list.total === 0) return null;
  const prev = list.page > 1 ? list.page - 1 : null;
  const next = list.page < list.pageCount ? list.page + 1 : null;
  const href = (page: number) => ({
    pathname: "/admin/orders" as const,
    query: adminOrdersHref({ ...query, page }),
  });

  return (
    <nav
      aria-label={t("pagination.label")}
      className="flex flex-wrap items-center justify-between gap-2 px-3 md:px-0"
    >
      <span className="text-[13px] text-muted-foreground">
        {t("count", { shown, total: list.total, size: ADMIN_ORDERS_PAGE_SIZE })}
        {list.pageCount > 1 &&
          ` · ${t("pagination.page", { page: list.page, count: list.pageCount })}`}
      </span>
      {list.pageCount > 1 && (
        <div className="flex gap-2">
          {prev ? (
            <Button asChild variant="neutral" size="sm">
              <Link href={href(prev)} rel="prev">
                {t("pagination.prev")}
              </Link>
            </Button>
          ) : (
            <Button variant="neutral" size="sm" disabled>
              {t("pagination.prev")}
            </Button>
          )}
          {next ? (
            <Button asChild variant="neutral" size="sm">
              <Link href={href(next)} rel="next">
                {t("pagination.next")}
              </Link>
            </Button>
          ) : (
            <Button variant="neutral" size="sm" disabled>
              {t("pagination.next")}
            </Button>
          )}
        </div>
      )}
    </nav>
  );
}
