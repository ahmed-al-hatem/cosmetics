import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  notInArray,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  exchangeRates,
  orderItems,
  orderStatusHistory,
  orders,
  productTranslations,
  productVariants,
  stockMovements,
  users,
  type orderStatusEnum,
} from "@/db/schema";
import { MANUAL_MOVEMENT_TYPES, type StockMovementType } from "@/features/inventory/admin";
import { countLowStock } from "@/features/inventory/server/inventory";
import { adminOrderTab, DUE_SOON_MS, type AdminOrderTab } from "@/features/orders/admin";
import {
  ACTIVITY_LIMIT,
  CHART_DAYS,
  fillDays,
  kpiDeltas,
  lastDayKeys,
  NOT_SALE_STATUSES,
  overviewPeriods,
  toKpis,
  TOP_PRODUCTS_LIMIT,
  type KpiDeltas,
  type Kpis,
  type OverviewRange,
  type Period,
  type Totals,
} from "../overview";

/**
 * نظرة عامة باللوحة (`/admin`, ƒ): كل الأرقام من قراءات مباشرة (مش مكاشة)، بالتوازي.
 * «مبيعات» = طلبات انعملت بالفترة ما عدا الملغى والمرتجع، بالليرة (`totalTry`، المرجع).
 * «مدفوع» = حوالة/واتساب اتأكد دفعها (`verified`) أو طلب انسلّم (الدفع عند الاستلام).
 * الأيام أيام إسطنبول. الصلاحية من الـ layout (`requireAdminPage`).
 */

type OrderStatus = (typeof orderStatusEnum.enumValues)[number];

const isSale = notInArray(orders.status, [...NOT_SALE_STATUSES]);
const isPaid = sql`(${orders.paymentStatus} = 'verified' or ${orders.status} = 'delivered')`;
const inPeriod = (p: Period) =>
  sql`${orders.createdAt} >= ${p.from} and ${orders.createdAt} <= ${p.to}`;
const istanbulDay = sql<string>`to_char(${orders.createdAt} at time zone 'Europe/Istanbul', 'YYYY-MM-DD')`;

export type DailySales = { day: string; salesTry: number; orders: number };

export type StatusCount = { tab: Exclude<AdminOrderTab, "all">; n: number };

export type TopProduct = {
  productId: number | null;
  name: string;
  quantity: number;
  revenueTry: number;
};

export type NeedsAction = {
  /** حوالات رفع الزبون إشعارها (awaiting_payment + submitted) */
  review: number;
  /** حجز بينتهي خلال `DUE_SOON_MS` (أو انتهى ولسا الـ cron ما لغاه) */
  dueSoon: number;
  /** جديد ← لازم يتجهّز */
  new: number;
  /** قيد التجهيز ← جاهز للشحن */
  processing: number;
  /** أحجام بحد التنبيه */
  lowStock: number;
};

export type CurrentRate = { usdToTry: string; at: Date; by: string | null } | null;

export type ActivityEntry =
  | {
      kind: "status";
      id: string;
      at: Date;
      actor: string;
      orderNumber: number;
      from: OrderStatus | null;
      to: OrderStatus;
    }
  | {
      kind: "stock";
      id: string;
      at: Date;
      actor: string;
      type: StockMovementType;
      delta: number;
      name: string;
      label: string | null;
    }
  | { kind: "rate"; id: string; at: Date; actor: string; usdToTry: string };

export type Overview = {
  range: OverviewRange;
  now: Date;
  kpis: { current: Kpis; previous: Kpis; deltas: KpiDeltas };
  daily: DailySales[];
  statuses: StatusCount[];
  top: TopProduct[];
  needsAction: NeedsAction;
  rate: CurrentRate;
  activity: ActivityEntry[];
};

/** ترتيب أشرطة «الطلبات حسب الحالة» — نفس تبويبات قائمة الطلبات */
const STATUS_ORDER: Exclude<AdminOrderTab, "all">[] = [
  "review",
  "awaiting",
  "new",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

async function loadTotals(current: Period, previous: Period) {
  const cur = inPeriod(current);
  const prev = inPeriod(previous);
  const [row] = await db
    .select({
      curSales: sql<number>`coalesce(sum(${orders.totalTry}) filter (where ${cur}), 0)`.mapWith(
        Number,
      ),
      curUsd: sql<number>`coalesce(sum(${orders.totalUsdCents}) filter (where ${cur}), 0)`.mapWith(
        Number,
      ),
      curOrders: sql<number>`count(*) filter (where ${cur})`.mapWith(Number),
      curPaid: sql<number>`count(*) filter (where ${cur} and ${isPaid})`.mapWith(Number),
      prevSales: sql<number>`coalesce(sum(${orders.totalTry}) filter (where ${prev}), 0)`.mapWith(
        Number,
      ),
      prevUsd:
        sql<number>`coalesce(sum(${orders.totalUsdCents}) filter (where ${prev}), 0)`.mapWith(
          Number,
        ),
      prevOrders: sql<number>`count(*) filter (where ${prev})`.mapWith(Number),
      prevPaid: sql<number>`count(*) filter (where ${prev} and ${isPaid})`.mapWith(Number),
    })
    .from(orders)
    .where(and(isSale, gte(orders.createdAt, previous.from), lte(orders.createdAt, current.to)));
  const current_: Totals = {
    salesTry: row.curSales,
    salesUsdCents: row.curUsd,
    orders: row.curOrders,
    paid: row.curPaid,
  };
  const previous_: Totals = {
    salesTry: row.prevSales,
    salesUsdCents: row.prevUsd,
    orders: row.prevOrders,
    paid: row.prevPaid,
  };
  return { current: toKpis(current_), previous: toKpis(previous_) };
}

async function loadDaily(now: Date): Promise<DailySales[]> {
  const keys = lastDayKeys(now, CHART_DAYS);
  const from = new Date(`${keys[0]}T00:00:00+03:00`);
  const rows = await db
    .select({
      day: istanbulDay,
      salesTry: sql<number>`sum(${orders.totalTry})`.mapWith(Number),
      orders: count(),
    })
    .from(orders)
    .where(and(isSale, gte(orders.createdAt, from), lte(orders.createdAt, now)))
    .groupBy(istanbulDay);
  return fillDays(keys, rows, (day) => ({ day, salesTry: 0, orders: 0 }));
}

/** كل الطلبات اللي انعملت بالفترة (الملغى كمان) حسب تبويب القائمة */
async function loadStatuses(current: Period): Promise<StatusCount[]> {
  const groups = await db
    .select({ status: orders.status, paymentStatus: orders.paymentStatus, n: count() })
    .from(orders)
    .where(inPeriod(current))
    .groupBy(orders.status, orders.paymentStatus);
  const counts = new Map<StatusCount["tab"], number>();
  for (const g of groups) {
    const tab = adminOrderTab(g);
    counts.set(tab, (counts.get(tab) ?? 0) + g.n);
  }
  return STATUS_ORDER.map((tab) => ({ tab, n: counts.get(tab) ?? 0 }));
}

/** الأكثر مبيعاً بآخر 7 أيام: القطع والإيراد حسب المنتج (الاسم الحالي، أو المنسوخ بالطلب إذا انحذف) */
async function loadTop(now: Date): Promise<TopProduct[]> {
  const from = new Date(`${lastDayKeys(now, CHART_DAYS)[0]}T00:00:00+03:00`);
  const quantity = sql<number>`sum(${orderItems.quantity})`.mapWith(Number);
  const revenueTry = sql<number>`sum(${orderItems.lineTotalTry})`.mapWith(Number);
  const name = sql<string>`coalesce(max(${productTranslations.name}), max(${orderItems.productName}))`;
  return (
    db
      .select({
        productId: orderItems.productId,
        name,
        quantity,
        revenueTry,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .leftJoin(
        productTranslations,
        and(
          eq(productTranslations.productId, orderItems.productId),
          eq(productTranslations.locale, "ar"),
        ),
      )
      .where(and(isSale, gte(orders.createdAt, from), lte(orders.createdAt, now)))
      // منتج انحذف (productId = null) ← كل اسم لحاله
      .groupBy(
        orderItems.productId,
        sql`case when ${orderItems.productId} is null then ${orderItems.productName} end`,
      )
      .orderBy(desc(quantity), desc(revenueTry), asc(name))
      .limit(TOP_PRODUCTS_LIMIT)
  );
}

async function loadNeedsAction(now: Date): Promise<NeedsAction> {
  const awaiting = eq(orders.status, "awaiting_payment");
  const soon = new Date(now.getTime() + DUE_SOON_MS);
  const [[row], lowStock] = await Promise.all([
    db
      .select({
        review:
          sql<number>`count(*) filter (where ${awaiting} and ${orders.paymentStatus} = 'submitted')`.mapWith(
            Number,
          ),
        dueSoon:
          sql<number>`count(*) filter (where ${awaiting} and ${orders.paymentStatus} <> 'submitted' and ${orders.paymentDueAt} <= ${soon})`.mapWith(
            Number,
          ),
        new: sql<number>`count(*) filter (where ${orders.status} = 'new')`.mapWith(Number),
        processing: sql<number>`count(*) filter (where ${orders.status} = 'processing')`.mapWith(
          Number,
        ),
      })
      .from(orders)
      .where(inArray(orders.status, ["awaiting_payment", "new", "processing"])),
    countLowStock(),
  ]);
  return { ...row, lowStock };
}

async function loadRate(): Promise<CurrentRate> {
  const [row] = await db
    .select({ usdToTry: exchangeRates.usdToTry, at: exchangeRates.createdAt, by: users.name })
    .from(exchangeRates)
    .leftJoin(users, eq(users.id, exchangeRates.createdBy))
    .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
    .limit(1);
  return row ?? null;
}

/** آخر تعديلات الأدمنين: حالات الطلبات، حركات المخزون اليدوية، وسعر الصرف */
async function loadActivity(): Promise<ActivityEntry[]> {
  const [statusRows, stockRows, rateRows] = await Promise.all([
    db
      .select({
        id: orderStatusHistory.id,
        at: orderStatusHistory.createdAt,
        actor: users.name,
        orderNumber: orders.orderNumber,
        from: orderStatusHistory.fromStatus,
        to: orderStatusHistory.toStatus,
      })
      .from(orderStatusHistory)
      .innerJoin(users, eq(users.id, orderStatusHistory.changedBy))
      .innerJoin(orders, eq(orders.id, orderStatusHistory.orderId))
      .orderBy(desc(orderStatusHistory.createdAt), desc(orderStatusHistory.id))
      .limit(ACTIVITY_LIMIT),
    db
      .select({
        id: stockMovements.id,
        at: stockMovements.createdAt,
        actor: users.name,
        type: stockMovements.type,
        delta: stockMovements.onHandDelta,
        name: productTranslations.name,
        label: productVariants.optionLabel,
      })
      .from(stockMovements)
      .innerJoin(users, eq(users.id, stockMovements.createdBy))
      .innerJoin(productVariants, eq(productVariants.id, stockMovements.variantId))
      .leftJoin(
        productTranslations,
        and(
          eq(productTranslations.productId, productVariants.productId),
          eq(productTranslations.locale, "ar"),
        ),
      )
      .where(inArray(stockMovements.type, [...MANUAL_MOVEMENT_TYPES]))
      .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
      .limit(ACTIVITY_LIMIT),
    db
      .select({
        id: exchangeRates.id,
        at: exchangeRates.createdAt,
        actor: users.name,
        usdToTry: exchangeRates.usdToTry,
      })
      .from(exchangeRates)
      .innerJoin(users, eq(users.id, exchangeRates.createdBy))
      .where(isNotNull(exchangeRates.createdBy))
      .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
      .limit(ACTIVITY_LIMIT),
  ]);

  const entries: ActivityEntry[] = [
    ...statusRows.map((r) => ({ ...r, kind: "status" as const, id: `status-${r.id}` })),
    ...stockRows.map((r) => ({
      ...r,
      kind: "stock" as const,
      id: `stock-${r.id}`,
      name: r.name ?? "",
      label: r.label?.ar ?? null,
    })),
    ...rateRows.map((r) => ({ ...r, kind: "rate" as const, id: `rate-${r.id}` })),
  ];
  return entries.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, ACTIVITY_LIMIT);
}

export async function loadOverview(
  range: OverviewRange,
  now: Date = new Date(),
): Promise<Overview> {
  const periods = overviewPeriods(range, now);
  const [totals, daily, statuses, top, needsAction, rate, activity] = await Promise.all([
    loadTotals(periods.current, periods.previous),
    loadDaily(now),
    loadStatuses(periods.current),
    loadTop(now),
    loadNeedsAction(now),
    loadRate(),
    loadActivity(),
  ]);
  return {
    range,
    now,
    kpis: { ...totals, deltas: kpiDeltas(totals.current, totals.previous) },
    daily,
    statuses,
    top,
    needsAction,
    rate,
    activity,
  };
}
