"use client";

import { Suspense, useTransition, type MouseEvent, type ReactNode } from "react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchXIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryStates } from "nuqs";
import { EmptyState } from "@/components/states/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import type { AppHref } from "@/i18n/absolute-url";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import {
  DEFAULT_LIST_STATE,
  DEFAULT_SEARCH_STATE,
  LIST_PAGE_SIZE,
  LIST_SORTS,
  SEARCH_SORTS,
  applyListing,
  type ListProduct,
  type ListSort,
  type ListState,
} from "../listing";
import { listSearchParams, searchListParams } from "../search-params";
import { ProductCard } from "./product-card";

export type CategoryChip = { key: string; label: string; href: AppHref; active: boolean };

type Props = {
  products: ListProduct[];
  chips: CategoryChip[];
  /** "تصفّح كل المنتجات" بحالة التصنيف الفاضي — بصفحة كل المنتجات ما في وين نروح */
  showBrowseAll: boolean;
  /** نتائج البحث: ترتيب "الأقرب" (الافتراضي) فوق ترتيبات القائمة */
  search?: boolean;
  /** عنوان الصفحة (h1) — بنفس سطر زر الترتيب. بدونه (البحث) السطر فيه العدد */
  heading?: ReactNode;
};

/**
 * قائمة المنتجات — الشاشات S-List و S-Skeleton و S-NoResults.
 *
 * nuqs بيقرأ الـ URL بـ `useSearchParams`، وبصفحة static هاد بيخلّي الجزء تحت أقرب `<Suspense>`
 * ينرسم بالمتصفح بس. لهيك الـ fallback هو نفس القائمة بالحالة الافتراضية (أول 24 منتج، الأحدث):
 * HTML الصفحة (وجوجل) بيشوف المنتجات، وبعد التحميل الحالة من الرابط بتاخد مكانها.
 */
export function ProductListing(props: Props) {
  return (
    <Suspense
      fallback={
        <ListingView {...props} state={props.search ? DEFAULT_SEARCH_STATE : DEFAULT_LIST_STATE} />
      }
    >
      <ListingWithUrlState {...props} />
    </Suspense>
  );
}

function ListingWithUrlState(props: Props) {
  const [query, setQuery] = useQueryStates(props.search ? searchListParams : listSearchParams);
  const state: ListState = { sort: query.sort, inStock: query.stock, page: query.page };

  return (
    <ListingView
      {...props}
      state={state}
      onSort={(sort) => void setQuery({ sort, page: null })}
      onInStock={(stock) => void setQuery({ stock, page: null })}
      onPage={(page) => void setQuery({ page }, { history: "push", scroll: true })}
      onClear={() => void setQuery({ sort: null, stock: null, page: null })}
    />
  );
}

function ListingView({
  products,
  chips,
  showBrowseAll,
  search,
  heading,
  state,
  onSort,
  onInStock,
  onPage,
  onClear,
}: Props & {
  state: ListState;
  onSort?: (sort: ListSort) => void;
  onInStock?: (inStock: boolean) => void;
  onPage?: (page: number) => void;
  onClear?: () => void;
}) {
  const t = useTranslations("catalog");
  const locale = useLocale();
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const result = applyListing(products, state);
  const defaults = search ? DEFAULT_SEARCH_STATE : DEFAULT_LIST_STATE;
  const filtered = state.inStock || state.sort !== defaults.sort;
  const count = products.length > 0 && (
    <p aria-live="polite" className="text-caption text-muted-foreground">
      {t("count", { count: result.total })}
    </p>
  );

  // التنقل بين التصنيفات: روابط حقيقية (للزحف)، والـ skeleton لو الصفحة الجاية تأخرت
  function onChip(event: MouseEvent<HTMLAnchorElement>, href: AppHref) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    startNavigation(() => router.push(href));
  }

  return (
    <div className="flex flex-col gap-3">
      {(heading || products.length > 0) && (
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div className="min-w-0">{heading ?? count}</div>
          {products.length > 0 && (
            <DropdownMenu dir={locale === "ar" ? "rtl" : "ltr"}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="neutral"
                  size="icon"
                  className="relative size-11 shrink-0"
                  aria-label={t("sort.menu")}
                >
                  <SlidersHorizontalIcon className="size-5" aria-hidden="true" />
                  {filtered && (
                    <span
                      aria-hidden="true"
                      className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full border-2 border-background bg-primary"
                    />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t("sort.label")}</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={state.sort}
                  onValueChange={(v) => onSort?.(v as ListSort)}
                >
                  {(search ? SEARCH_SORTS : LIST_SORTS).map((sort) => (
                    <DropdownMenuRadioItem key={sort} value={sort}>
                      {t(`sort.${sort}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={state.inStock}
                  onCheckedChange={(checked) => onInStock?.(checked === true)}
                >
                  {t("inStockOnly")}
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}

      {chips.length > 1 && (
        <nav aria-label={t("chips.label")} className="-mx-3 md:mx-0">
          <ul className="flex [scrollbar-width:none] gap-2 overflow-x-auto px-3 pb-1 md:flex-wrap md:overflow-visible md:px-0">
            {chips.map((chip) => (
              <li key={chip.key} className="shrink-0">
                <Link
                  href={chip.href}
                  aria-current={chip.active ? "page" : undefined}
                  onClick={(e) => onChip(e, chip.href)}
                  className={cn(
                    "flex h-11 items-center rounded-full border px-4 text-sm whitespace-nowrap transition-colors",
                    chip.active
                      ? "border-primary bg-accent font-bold text-primary"
                      : "border-input bg-background text-foreground-soft hover:bg-muted",
                  )}
                >
                  {chip.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {heading && count}

      <div className="relative" aria-busy={navigating || undefined}>
        {result.total > 0 ? (
          <ProductGrid items={result.items} />
        ) : (
          <EmptyState
            icon={SearchXIcon}
            title={t("empty.title")}
            description={products.length > 0 ? t("empty.filtered") : t("empty.none")}
            action={
              products.length > 0 ? (
                <Button variant="outline" onClick={onClear}>
                  {t("empty.clear")}
                </Button>
              ) : showBrowseAll ? (
                <Link href="/products" className={buttonVariants({ variant: "outline" })}>
                  {t("empty.browseAll")}
                </Link>
              ) : null
            }
          />
        )}
        {navigating && (
          <div className="absolute inset-0 animate-appear-late bg-background">
            <ProductGridSkeleton label={t("loading")} />
          </div>
        )}
      </div>

      {result.pageCount > 1 && (
        <nav
          aria-label={t("pagination.label")}
          className="flex items-center justify-center gap-3 pt-2"
        >
          <Button
            variant="neutral"
            size="icon"
            aria-label={t("pagination.previous")}
            disabled={result.page <= 1}
            onClick={() => onPage?.(result.page - 1)}
          >
            <ChevronLeftIcon className="rtl:-scale-x-100" aria-hidden="true" />
          </Button>
          <span className="text-sm tabular-nums">
            {t("pagination.status", { page: result.page, count: result.pageCount })}
          </span>
          <Button
            variant="neutral"
            size="icon"
            aria-label={t("pagination.next")}
            disabled={result.page >= result.pageCount}
            onClick={() => onPage?.(result.page + 1)}
          >
            <ChevronRightIcon className="rtl:-scale-x-100" aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}

const GRID = "grid grid-cols-2 gap-x-3 gap-y-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

function ProductGrid({ items }: { items: ListProduct[] }) {
  return (
    <ul className={GRID}>
      {items.map((product, i) => (
        <li key={product.id} className="flex">
          {/* أول صفّين فوق الطي على الموبايل */}
          <ProductCard product={product} priority={i < 4} headingLevel={2} />
        </li>
      ))}
    </ul>
  );
}

/** نفس مقاسات الكرت حتى ما يقفز شي (DESIGN.md §6 Skeleton) */
export function ProductGridSkeleton({ label, count = 8 }: { label: string; count?: number }) {
  return (
    <div role="status" aria-label={label} className={GRID}>
      {Array.from({ length: Math.min(count, LIST_PAGE_SIZE) }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="aspect-[6/5] rounded-lg" />
          <Skeleton className="h-3.5" />
          <Skeleton className="h-3.5 w-[70%]" />
          <Skeleton className="h-[18px] w-[45%]" />
          <Skeleton className="h-11 rounded-lg" />
        </div>
      ))}
    </div>
  );
}
