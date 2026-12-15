import { getTranslations } from "next-intl/server";
import { ImageIcon, PackageSearchIcon, PlusIcon } from "lucide-react";
import { StoreImage } from "@/components/store-image";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import {
  ADMIN_PRODUCT_TABS,
  adminProductsHref,
  PRODUCT_STATUS_TONE,
  type AdminProductsQuery,
} from "@/features/catalog/admin";
import type { AdminProductRow, AdminProductsList } from "@/features/catalog/server/admin-products";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry, formatUsdCents } from "@/utils/format";
import { AdminProductsSearch, ArchiveButton, FeaturedToggle } from "./admin-product-controls";

type T = (key: string, values?: Record<string, string | number>) => string;

/**
 * قائمة المنتجات (canvas `A-Products` / `M-Products`): بحث بالاسم أو الرمز، تبويبات الحالة بعدّاداتها،
 * جدول على سطح المكتب وكروت على الموبايل (نجمة «مميز» وزر «منتج جديد» عائم)، 25 بالصفحة.
 */
export async function AdminProductsPage({
  query,
  list,
}: {
  query: AdminProductsQuery;
  list: AdminProductsList;
}) {
  const t = (await getTranslations("admin.products")) as unknown as T;
  const filtered = query.q !== "" || query.tab !== "all";

  return (
    <div className="flex flex-col gap-3 py-3 md:gap-4 md:px-6 md:py-4">
      <div className="px-3 md:max-w-xl md:px-0">
        <AdminProductsSearch query={query} />
      </div>

      <nav
        aria-label={t("tabs.label")}
        className="[scrollbar-width:none] overflow-x-auto px-3 md:px-0"
      >
        <ul className="flex gap-2 md:flex-wrap">
          {ADMIN_PRODUCT_TABS.map((tab) => {
            const on = query.tab === tab;
            return (
              <li key={tab} className="shrink-0">
                <Link
                  href={{
                    pathname: "/admin/products",
                    query: adminProductsHref({ ...query, tab, page: 1 }),
                  }}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                    on
                      ? "border-primary bg-accent font-bold"
                      : "border-input bg-background hover:bg-muted",
                  )}
                >
                  {t(`tabs.${tab}`)}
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
              icon={PackageSearchIcon}
              title={t("empty.title")}
              description={t("empty.body")}
              action={
                <Button asChild variant="neutral" size="default">
                  <Link href="/admin/products">{t("empty.clear")}</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={PackageSearchIcon}
              title={t("empty.none")}
              description={t("empty.noneBody")}
              action={
                <Button asChild size="default">
                  <Link href="/admin/products/new">{t("new")}</Link>
                </Button>
              }
            />
          )}
        </section>
      ) : (
        <>
          <ul className="flex flex-col gap-2.5 px-3 md:hidden">
            {list.rows.map((row) => (
              <li key={row.id}>
                <ProductCard row={row} t={t} />
              </li>
            ))}
          </ul>

          <section className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
            <table className="w-full min-w-[860px] text-sm" aria-label={t("table.label")}>
              <thead className="bg-muted/60 text-xs font-bold text-muted-foreground">
                <tr className="border-b border-admin-canvas">
                  {(["product", "category", "price", "stock", "featured", "status"] as const).map(
                    (col) => (
                      <th key={col} scope="col" className="px-4 py-3 text-start font-bold">
                        {t(`table.${col}`)}
                      </th>
                    ),
                  )}
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">{t("table.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.rows.map((row) => (
                  <ProductTableRow key={row.id} row={row} t={t} />
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      <Pagination query={query} list={list} t={t} />

      {/* موبايل: «منتج جديد» عائم فوق القائمة (canvas `M-Products`) */}
      <Link
        href="/admin/products/new"
        className="fixed end-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex h-14 items-center gap-2 rounded-full bg-buy px-5 text-base font-bold text-buy-foreground shadow-[0_8px_24px_rgba(24,27,31,.22)] transition-transform active:scale-[.96] md:hidden"
      >
        <PlusIcon className="size-[22px]" strokeWidth={2.4} aria-hidden="true" />
        {t("new")}
      </Link>
      <div aria-hidden="true" className="h-16 md:hidden" />
    </div>
  );
}

function editHref(row: AdminProductRow) {
  return { pathname: "/admin/products/[id]" as const, params: { id: String(row.id) } };
}

function Thumb({ row, size }: { row: AdminProductRow; size: 44 | 64 }) {
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted text-muted-foreground",
        size === 64 ? "size-16" : "size-11 rounded-[10px]",
      )}
    >
      {row.imageUrl ? (
        <StoreImage src={row.imageUrl} alt="" fill sizes={`${size}px`} className="object-cover" />
      ) : (
        <ImageIcon className="size-5" strokeWidth={1.4} aria-hidden="true" />
      )}
    </span>
  );
}

function priceLines(row: AdminProductRow, t: T) {
  if (row.priceUsdCents === null || row.priceTry === null) return null;
  const usd = formatUsdCents(row.priceUsdCents);
  const tl = formatTry(row.priceTry);
  const many = row.variantCount > 1;
  return {
    usd: many ? t("fromPrice", { price: usd }) : usd,
    tl: `= ${tl}`,
  };
}

function stockText(row: AdminProductRow, t: T) {
  return row.available <= 0 ? t("out") : t("available", { count: row.available });
}

function stockTone(row: AdminProductRow) {
  if (row.available <= 0) return "text-error-foreground";
  return row.low ? "text-warning-foreground" : "text-foreground-soft";
}

function StatusBadge({ row, t }: { row: AdminProductRow; t: T }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
        PRODUCT_STATUS_TONE[row.status],
      )}
    >
      {t(`status.${row.status}`)}
    </span>
  );
}

function ProductCard({ row, t }: { row: AdminProductRow; t: T }) {
  const name = row.name || t("unnamed");
  const price = priceLines(row, t);
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-border bg-card p-2.5">
      <Link
        href={editHref(row)}
        aria-label={t("editAria", { name })}
        className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
      >
        <Thumb row={row} size={64} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span dir="auto" className="truncate text-[15px] font-bold">
            {name}
          </span>
          {price && (
            <span className="flex items-baseline gap-1.5">
              <span className="font-bold whitespace-nowrap">{price.usd}</span>
              <span className="text-[13px] whitespace-nowrap text-muted-foreground">
                {price.tl}
              </span>
            </span>
          )}
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge row={row} t={t} />
            <span className={cn("text-[13px] font-bold", stockTone(row))}>{stockText(row, t)}</span>
          </span>
        </span>
      </Link>
      {row.status !== "archived" && (
        <FeaturedToggle
          productId={row.id}
          name={name}
          featured={row.isFeatured}
          appearance="star"
        />
      )}
    </div>
  );
}

function ProductTableRow({ row, t }: { row: AdminProductRow; t: T }) {
  const name = row.name || t("unnamed");
  const price = priceLines(row, t);
  return (
    <tr className="border-b border-admin-canvas last:border-b-0 hover:bg-muted/70">
      <td className="px-4 py-2.5">
        <span className="flex min-w-0 items-center gap-2.5">
          <Thumb row={row} size={44} />
          <span className="flex min-w-0 flex-col">
            <Link href={editHref(row)} dir="auto" className="truncate font-bold hover:underline">
              {name}
            </Link>
            <span className="text-xs text-muted-foreground">
              {row.sku ? (
                <span dir="ltr">{row.sku}</span>
              ) : (
                row.variantCount > 1 && t("sizes", { count: row.variantCount })
              )}
            </span>
          </span>
        </span>
      </td>
      <td className="px-4 py-2.5">{row.categoryName ?? t("noCategory")}</td>
      <td className="px-4 py-2.5">
        {price && (
          <span className="flex flex-col whitespace-nowrap">
            <span className="font-bold">{price.usd}</span>
            <span className="text-xs text-muted-foreground">{price.tl}</span>
          </span>
        )}
      </td>
      <td className="px-4 py-2.5">
        <span className="flex flex-col">
          <span className={cn("font-bold", stockTone(row))}>{stockText(row, t)}</span>
          <span className="text-xs text-muted-foreground">
            {row.reserved > 0 ? t("reserved", { count: row.reserved }) : t("noReserved")}
          </span>
        </span>
      </td>
      <td className="px-4 py-2.5">
        {row.status !== "archived" && (
          <FeaturedToggle
            productId={row.id}
            name={name}
            featured={row.isFeatured}
            appearance="switch"
          />
        )}
      </td>
      <td className="px-4 py-2.5">
        <StatusBadge row={row} t={t} />
      </td>
      <td className="px-4 py-2.5">
        <span className="flex items-center justify-end gap-3">
          <Link
            href={editHref(row)}
            className="font-bold text-link hover:text-link-hover hover:underline"
          >
            {t("edit")}
          </Link>
          <ArchiveButton productId={row.id} name={name} archived={row.status === "archived"} />
        </span>
      </td>
    </tr>
  );
}

function Pagination({
  query,
  list,
  t,
}: {
  query: AdminProductsQuery;
  list: AdminProductsList;
  t: T;
}) {
  if (list.total === 0) return null;
  const prev = list.page > 1 ? list.page - 1 : null;
  const next = list.page < list.pageCount ? list.page + 1 : null;
  const href = (page: number) => ({
    pathname: "/admin/products" as const,
    query: adminProductsHref({ ...query, page }),
  });

  return (
    <nav
      aria-label={t("pagination.label")}
      className="flex flex-wrap items-center justify-between gap-2 px-3 md:px-0"
    >
      <span className="text-[13px] text-muted-foreground">
        {t("count", { shown: list.rows.length, total: list.total })}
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
