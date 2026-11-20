import { getTranslations } from "next-intl/server";
import { CalendarClockIcon, CheckCircle2Icon, HistoryIcon } from "lucide-react";
import { EmptyState } from "@/components/states/empty-state";
import { Button } from "@/components/ui/button";
import { expiryTone, inventoryHref, type InventoryQuery } from "@/features/inventory/admin";
import type {
  ExpiringBatch,
  InventoryPage,
  MovementRow,
  RestockRow,
} from "@/features/inventory/server/inventory";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime, formatRelative } from "@/utils/format";
import { AdjustStockButton, BatchDepletedButton } from "./admin-inventory-actions";

/**
 * صفحة المخزون (canvas `A-Inventory`): بطاقات الملخص، «يحتاج تعبئة» (تعديل يدوي بنافذة)، الدفعات
 * قريبة الانتهاء (للوحة بس)، وسجل الحركات مع مين ولّيش — 25 بالصفحة، وفلتر حجم واحد بالرابط.
 * جداول على سطح المكتب وكروت على الموبايل.
 */

type T = Awaited<ReturnType<typeof getTranslations<"admin.inventory">>>;

const TONE = {
  error: "bg-error text-error-foreground",
  warning: "bg-warning text-warning-foreground",
} as const;

/**
 * «المنتج · الحجم» — كل جزء معزول (FSI…PDI): اسم فيه لاتيني وأرقام («SPF 50») ما بيلزق برقم
 * الحجم («75 مل») ويتقلب الترتيب.
 */
export const variantName = (row: { name: string; label: string | null }) =>
  row.label ? `⁨${row.name}⁩ · ⁨${row.label}⁩` : row.name;

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** «MM/YYYY» كما على العبوة (نفس صيغة فورم المنتج) */
const expiryMonth = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export async function AdminInventoryPage({
  query,
  data,
  now,
}: {
  query: InventoryQuery;
  data: InventoryPage;
  now: Date;
}) {
  const t = await getTranslations("admin.inventory");
  const { summary } = data;
  const cards = [
    { key: "low", n: summary.low, hint: t("summary.lowHint") },
    { key: "out", n: summary.out, hint: t("summary.outHint") },
    { key: "reserved", n: summary.reserved, hint: t("summary.reservedHint") },
    {
      key: "expiring",
      n: summary.expiringBatches,
      hint: t("summary.expiringHint", { days: data.batches.warningDays }),
    },
  ] as const;

  return (
    <div className="flex flex-col gap-4 px-3 py-3 md:px-6 md:py-4">
      <section aria-label={t("summary.label")}>
        <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-4">
          {cards.map((card) => (
            <li
              key={card.key}
              className="flex flex-col gap-1 rounded-xl border border-border bg-card p-3.5 md:p-5"
            >
              <span className="text-[13px] font-bold text-muted-foreground">
                {t(`summary.${card.key}`)}
              </span>
              <span className="text-2xl leading-tight font-bold tabular-nums md:text-3xl">
                {card.n}
              </span>
              <span className="text-xs leading-relaxed text-muted-foreground md:text-[13px]">
                {card.hint}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-col gap-4 min-[1400px]:flex-row min-[1400px]:items-start">
        <RestockSection data={data.restock} t={t} />
        <BatchesSection data={data.batches} t={t} />
      </div>

      <MovesSection query={query} data={data.moves} now={now} t={t} />
    </div>
  );
}

function SectionHead({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-4 pt-4 pb-3 md:px-5 md:pt-5">
      <h2 className="text-lg leading-snug font-bold">{title}</h2>
      {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
    </div>
  );
}

/* ───────────────────────── يحتاج تعبئة ───────────────────────── */

function AvailableBadge({ row, t }: { row: RestockRow; t: T }) {
  const out = row.available <= 0;
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
        out ? TONE.error : TONE.warning,
      )}
    >
      {out ? t("restock.out") : t("restock.availableCount", { count: row.available })}
    </span>
  );
}

function historyHref(variantId: number) {
  return { pathname: "/admin/inventory" as const, query: inventoryHref({ variant: variantId }) };
}

function RestockActions({ row, t }: { row: RestockRow; t: T }) {
  const name = variantName(row);
  return (
    <span className="flex items-center justify-end gap-3">
      <Link
        href={historyHref(row.variantId)}
        aria-label={t("restock.historyAria", { name })}
        className="flex h-11 items-center px-1 text-sm font-bold text-link hover:text-link-hover hover:underline"
      >
        {t("restock.history")}
      </Link>
      <AdjustStockButton
        variant={{
          id: row.variantId,
          name,
          onHand: row.onHand,
          reserved: row.reserved,
        }}
      />
    </span>
  );
}

function RestockSection({ data, t }: { data: InventoryPage["restock"]; t: T }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card min-[1400px]:flex-[3]">
      <SectionHead title={t("restock.title")} description={t("restock.description")} />
      {data.rows.length === 0 ? (
        <EmptyState
          icon={CheckCircle2Icon}
          title={t("restock.emptyTitle")}
          description={t("restock.emptyBody")}
        />
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border border-t border-border md:hidden">
            {data.rows.map((row) => (
              <li key={row.variantId} className="flex flex-col gap-2 px-4 py-3">
                <span className="flex items-start justify-between gap-2">
                  <ProductName row={row} />
                  <AvailableBadge row={row} t={t} />
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {t("restock.onHand")} <bdi className="tabular-nums">{row.onHand}</bdi>
                  {" · "}
                  {t("restock.reserved")} <bdi className="tabular-nums">{row.reserved}</bdi>
                  {" · "}
                  {t("restock.threshold", { n: row.threshold })}
                </span>
                <RestockActions row={row} t={t} />
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[620px] text-sm" aria-label={t("restock.label")}>
              <thead className="bg-muted/60 text-xs font-bold text-muted-foreground">
                <tr className="border-y border-admin-canvas">
                  {(["product", "onHand", "reserved", "available"] as const).map((col) => (
                    <th key={col} scope="col" className="px-4 py-3 text-start font-bold">
                      {t(`restock.${col}`)}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">{t("restock.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr
                    key={row.variantId}
                    className="border-b border-admin-canvas last:border-b-0 hover:bg-muted/70"
                  >
                    <td className="px-4 py-2">
                      <ProductName row={row} />
                    </td>
                    <td className="px-4 py-2 tabular-nums">{row.onHand}</td>
                    <td className="px-4 py-2 tabular-nums">{row.reserved}</td>
                    <td className="px-4 py-2">
                      <span className="flex flex-col items-start gap-0.5">
                        <AvailableBadge row={row} t={t} />
                        <span className="text-xs text-muted-foreground">
                          {t("restock.threshold", { n: row.threshold })}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <RestockActions row={row} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > data.rows.length && (
            <p className="border-t border-border px-4 py-3 text-[13px] text-muted-foreground">
              {t("restock.more", { shown: data.rows.length, total: data.total })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

function ProductName({
  row,
}: {
  row: { productId: number; name: string; label: string | null; sku?: string | null };
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <Link
        href={{ pathname: "/admin/products/[id]", params: { id: String(row.productId) } }}
        dir="auto"
        className="font-bold hover:underline"
      >
        {row.name}
      </Link>
      {(row.label || row.sku) && (
        <span className="text-xs text-muted-foreground">
          {row.label}
          {row.label && row.sku && " · "}
          {row.sku && <bdi dir="ltr">{row.sku}</bdi>}
        </span>
      )}
    </span>
  );
}

/* ───────────────────────── الدفعات ───────────────────────── */

function ExpiryBadge({ batch, t }: { batch: ExpiringBatch; t: T }) {
  const text =
    batch.daysLeft < 0
      ? t("batches.expired")
      : batch.daysLeft === 0
        ? t("batches.today")
        : t("batches.daysLeft", { count: batch.daysLeft });
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span
        className={cn(
          "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
          TONE[expiryTone(batch.daysLeft)],
        )}
      >
        {text}
      </span>
      <span dir="ltr" className="text-xs text-muted-foreground tabular-nums">
        {expiryMonth(batch.expiryDate)}
      </span>
    </span>
  );
}

function BatchesSection({ data, t }: { data: InventoryPage["batches"]; t: T }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card min-[1400px]:flex-[2]">
      <SectionHead title={t("batches.title")} description={t("batches.description")} />
      {data.rows.length === 0 ? (
        <EmptyState
          icon={CalendarClockIcon}
          title={t("batches.empty", { days: data.warningDays })}
        />
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border border-t border-border">
            {data.rows.map((batch) => (
              <li key={batch.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <ProductName row={batch} />
                  <span className="text-xs text-muted-foreground">
                    {batch.lotNumber && (
                      <>
                        <bdi dir="ltr">{batch.lotNumber}</bdi>
                        {" · "}
                      </>
                    )}
                    {t("batches.quantity")}{" "}
                    <bdi className="font-bold text-foreground tabular-nums">{batch.quantity}</bdi>
                  </span>
                </span>
                <ExpiryBadge batch={batch} t={t} />
                <BatchDepletedButton batchId={batch.id} name={variantName(batch)} />
              </li>
            ))}
          </ul>
          {data.total > data.rows.length && (
            <p className="border-t border-border px-4 py-3 text-[13px] text-muted-foreground">
              {t("batches.more", { shown: data.rows.length, total: data.total })}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/* ───────────────────────── سجل الحركات ───────────────────────── */

function MoveQty({ move, t }: { move: MovementRow; t: T }) {
  if (move.onHandDelta !== 0) {
    return (
      <bdi dir="ltr" className="font-bold tabular-nums">
        {signed(move.onHandDelta)}
      </bdi>
    );
  }
  return (
    <span className="whitespace-nowrap">
      {t("moves.reservedQty", { qty: signed(move.reservedDelta) })}
    </span>
  );
}

function MoveRef({ move, t }: { move: MovementRow; t: T }) {
  return (
    <span className="flex min-w-0 flex-col">
      {move.orderNumber !== null && (
        <Link
          href={{
            pathname: "/admin/orders/[number]",
            params: { number: String(move.orderNumber) },
          }}
          className="font-bold text-link hover:text-link-hover hover:underline"
        >
          {t("moves.order", { number: `⁨#${move.orderNumber}⁩` })}
        </Link>
      )}
      {move.note && (
        <span dir="auto" className="text-muted-foreground">
          {move.note}
        </span>
      )}
    </span>
  );
}

function actor(move: MovementRow, t: T) {
  if (move.actorId === null) return t("moves.system");
  return move.actorName ?? t("moves.unknown");
}

function When({ date, now }: { date: Date; now: Date }) {
  return (
    <time dateTime={date.toISOString()} title={formatDateTime(date)} className="whitespace-nowrap">
      {formatRelative(date, now)}
    </time>
  );
}

function MovesSection({
  query,
  data,
  now,
  t,
}: {
  query: InventoryQuery;
  data: InventoryPage["moves"];
  now: Date;
  t: T;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-end justify-between gap-2 pe-4 md:pe-5">
        <SectionHead
          title={
            data.variant
              ? t("moves.filtered", { name: variantName(data.variant) })
              : t("moves.title")
          }
          description={t("moves.description")}
        />
        {query.variant && (
          <Button asChild variant="neutral" size="sm" className="ms-4 mb-3 md:ms-5">
            <Link href="/admin/inventory">{t("moves.clear")}</Link>
          </Button>
        )}
      </div>

      {data.rows.length === 0 ? (
        <EmptyState icon={HistoryIcon} title={t("moves.empty")} />
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border border-t border-border md:hidden">
            {data.rows.map((move) => (
              <li key={move.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                <span className="flex items-start justify-between gap-2">
                  <span dir="auto" className="min-w-0 font-bold">
                    {variantName(move)}
                  </span>
                  <MoveQty move={move} t={t} />
                </span>
                <span className="text-[13px]">
                  {t(`types.${move.type}`)}
                  {" · "}
                  {actor(move, t)}
                  {" · "}
                  <span className="text-muted-foreground">
                    <When date={move.createdAt} now={now} />
                  </span>
                </span>
                <span className="text-[13px]">
                  <MoveRef move={move} t={t} />
                </span>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-sm" aria-label={t("moves.label")}>
              <thead className="bg-muted/60 text-xs font-bold text-muted-foreground">
                <tr className="border-y border-admin-canvas">
                  {(["product", "type", "quantity", "ref", "by", "when"] as const).map((col) => (
                    <th key={col} scope="col" className="px-4 py-3 text-start font-bold">
                      {t(`moves.${col}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((move) => (
                  <tr
                    key={move.id}
                    className="border-b border-admin-canvas align-top last:border-b-0 hover:bg-muted/70"
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={historyHref(move.variantId)}
                        dir="auto"
                        className="hover:underline"
                      >
                        {variantName(move)}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{t(`types.${move.type}`)}</td>
                    <td className="px-4 py-2.5">
                      <MoveQty move={move} t={t} />
                    </td>
                    <td className="max-w-72 px-4 py-2.5">
                      <MoveRef move={move} t={t} />
                    </td>
                    <td className="px-4 py-2.5" dir="auto">
                      {actor(move, t)}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      <When date={move.createdAt} now={now} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <MovesPagination query={query} data={data} t={t} />
    </section>
  );
}

function MovesPagination({
  query,
  data,
  t,
}: {
  query: InventoryQuery;
  data: InventoryPage["moves"];
  t: T;
}) {
  if (data.total === 0) return null;
  const prev = data.page > 1 ? data.page - 1 : null;
  const next = data.page < data.pageCount ? data.page + 1 : null;
  const href = (page: number) => ({
    pathname: "/admin/inventory" as const,
    query: inventoryHref({ ...query, page }),
  });

  return (
    <nav
      aria-label={t("moves.pagination.label")}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3"
    >
      <span className="text-[13px] text-muted-foreground">
        {t("moves.count", { total: data.total })}
        {data.pageCount > 1 &&
          ` · ${t("moves.pagination.page", { page: data.page, count: data.pageCount })}`}
      </span>
      {data.pageCount > 1 && (
        <div className="flex gap-2">
          {prev ? (
            <Button asChild variant="neutral" size="sm">
              <Link href={href(prev)} rel="prev">
                {t("moves.pagination.prev")}
              </Link>
            </Button>
          ) : (
            <Button variant="neutral" size="sm" disabled>
              {t("moves.pagination.prev")}
            </Button>
          )}
          {next ? (
            <Button asChild variant="neutral" size="sm">
              <Link href={href(next)} rel="next">
                {t("moves.pagination.next")}
              </Link>
            </Button>
          ) : (
            <Button variant="neutral" size="sm" disabled>
              {t("moves.pagination.next")}
            </Button>
          )}
        </div>
      )}
    </nav>
  );
}
