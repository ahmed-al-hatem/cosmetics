import "server-only";
import { and, asc, count, desc, eq, lte, ne, sql, sum, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  orders,
  productTranslations,
  productVariants,
  products,
  stockBatches,
  stockMovements,
  users,
} from "@/db/schema";
import { storefrontPaths } from "@/features/catalog/server/product-write";
import { getSettings } from "@/features/settings/server/settings";
import {
  INVENTORY_LIST_LIMIT,
  INVENTORY_MOVES_PAGE_SIZE,
  type InventoryQuery,
  type StockMovementType,
} from "../admin";
import { InventoryError } from "../errors";
import type { StockAdjustInput } from "../schemas";
import { applyStockMovement, lockVariants } from "./movements";

/**
 * المخزون باللوحة: قراءات صفحة `/admin/inventory` (مش مكاشة — المخزون بيتغيّر مع كل طلب)،
 * والتعديل اليدوي (عبر `applyStockMovement` بس، باسم الأدمن وسببه). الصلاحية: الصفحة من الـ layout
 * (`requireAdminPage`)، والكتابة من الـ action (`requireAdmin`).
 */

const available = sql<number>`${productVariants.stockOnHand} - ${productVariants.stockReserved}`;

/** حد التنبيه: تبع الحجم، أو الافتراضي من الإعدادات */
const isLow = (defaultThreshold: number) =>
  sql`${available} <= coalesce(${productVariants.lowStockThreshold}, ${defaultThreshold})`;

/** أحجام بتنعدّ بالمخزون: فعّالة ومنتجها مش مؤرشف */
const countedVariant = and(eq(productVariants.isActive, true), ne(products.status, "archived"));

/** أيام لانتهاء الدفعة بيوم إسطنبول (سالب = انتهت) */
const daysLeft = sql<number>`(${stockBatches.expiryDate} - (now() at time zone 'Europe/Istanbul')::date)`;

const arName = and(
  eq(productTranslations.productId, productVariants.productId),
  eq(productTranslations.locale, "ar"),
);

export type InventorySummary = {
  /** متاح ≤ حد التنبيه (بما فيه النافد) */
  low: number;
  out: number;
  reserved: number;
  expiringBatches: number;
};

export type RestockRow = {
  variantId: number;
  productId: number;
  name: string;
  label: string | null;
  sku: string | null;
  onHand: number;
  reserved: number;
  available: number;
  threshold: number;
};

export type ExpiringBatch = {
  id: number;
  variantId: number;
  productId: number;
  name: string;
  label: string | null;
  lotNumber: string | null;
  /** `YYYY-MM-DD` */
  expiryDate: string;
  daysLeft: number;
  quantity: number;
};

export type MovementRow = {
  id: number;
  variantId: number;
  productId: number;
  name: string;
  label: string | null;
  type: StockMovementType;
  onHandDelta: number;
  reservedDelta: number;
  onHandAfter: number;
  orderNumber: number | null;
  note: string | null;
  /** null = النظام (الطلبات والـ cron) */
  actorId: string | null;
  actorName: string | null;
  createdAt: Date;
};

export type InventoryPage = {
  summary: InventorySummary;
  restock: { rows: RestockRow[]; total: number };
  batches: { rows: ExpiringBatch[]; total: number; warningDays: number };
  moves: {
    rows: MovementRow[];
    total: number;
    page: number;
    pageCount: number;
    /** فلتر `?variant=` — اسم الحجم للشريحة (null ← ما في فلتر أو الحجم مش موجود) */
    variant: { id: number; name: string; label: string | null } | null;
  };
};

/** عدد الأحجام بحد التنبيه — لشارة «المخزون» بالقائمة */
export async function countLowStock(): Promise<number> {
  const settings = await getSettings();
  const [row] = await db
    .select({ n: count() })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(countedVariant, isLow(settings.inventory.defaultLowStockThreshold)));
  return row.n;
}

export async function loadInventoryPage(query: InventoryQuery): Promise<InventoryPage> {
  const settings = await getSettings();
  const threshold = settings.inventory.defaultLowStockThreshold;
  const warningDays = settings.inventory.expiryWarningDays;
  const lowWhere = and(countedVariant, isLow(threshold));
  const batchWhere = and(
    eq(stockBatches.isDepleted, false),
    sql`${stockBatches.expiryDate} is not null`,
    lte(daysLeft, warningDays),
  );
  const movesWhere: SQL | undefined = query.variant
    ? eq(stockMovements.variantId, query.variant)
    : undefined;

  const [[counts], [batchCount], [moveCount], restockRows, batchRows, variant] = await Promise.all([
    db
      .select({
        low: sql<number>`count(*) filter (where ${isLow(threshold)})`.mapWith(Number),
        out: sql<number>`count(*) filter (where ${available} <= 0)`.mapWith(Number),
        reserved: sum(productVariants.stockReserved).mapWith(Number),
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(countedVariant),
    db.select({ n: count() }).from(stockBatches).where(batchWhere),
    db.select({ n: count() }).from(stockMovements).where(movesWhere),
    db
      .select({
        variantId: productVariants.id,
        productId: productVariants.productId,
        name: productTranslations.name,
        optionLabel: productVariants.optionLabel,
        sku: productVariants.sku,
        onHand: productVariants.stockOnHand,
        reserved: productVariants.stockReserved,
        available,
        threshold: sql<number>`coalesce(${productVariants.lowStockThreshold}, ${threshold})`,
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .leftJoin(productTranslations, arName)
      .where(lowWhere)
      .orderBy(asc(available), asc(productTranslations.name), asc(productVariants.id))
      .limit(INVENTORY_LIST_LIMIT),
    db
      .select({
        id: stockBatches.id,
        variantId: stockBatches.variantId,
        productId: productVariants.productId,
        name: productTranslations.name,
        optionLabel: productVariants.optionLabel,
        lotNumber: stockBatches.lotNumber,
        expiryDate: stockBatches.expiryDate,
        daysLeft,
        quantity: stockBatches.quantity,
      })
      .from(stockBatches)
      .innerJoin(productVariants, eq(productVariants.id, stockBatches.variantId))
      .leftJoin(productTranslations, arName)
      .where(batchWhere)
      .orderBy(asc(stockBatches.expiryDate), asc(stockBatches.id))
      .limit(INVENTORY_LIST_LIMIT),
    query.variant
      ? db
          .select({
            id: productVariants.id,
            name: productTranslations.name,
            optionLabel: productVariants.optionLabel,
          })
          .from(productVariants)
          .leftJoin(productTranslations, arName)
          .where(eq(productVariants.id, query.variant))
          .then(([r]) => r ?? null)
      : null,
  ]);

  const pageCount = Math.max(1, Math.ceil(moveCount.n / INVENTORY_MOVES_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const moveRows = await db
    .select({
      id: stockMovements.id,
      variantId: stockMovements.variantId,
      productId: productVariants.productId,
      name: productTranslations.name,
      optionLabel: productVariants.optionLabel,
      type: stockMovements.type,
      onHandDelta: stockMovements.onHandDelta,
      reservedDelta: stockMovements.reservedDelta,
      onHandAfter: stockMovements.onHandAfter,
      orderNumber: orders.orderNumber,
      note: stockMovements.note,
      actorId: stockMovements.createdBy,
      actorName: users.name,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(productVariants, eq(productVariants.id, stockMovements.variantId))
    .leftJoin(productTranslations, arName)
    .leftJoin(orders, eq(orders.id, stockMovements.orderId))
    .leftJoin(users, eq(users.id, stockMovements.createdBy))
    .where(movesWhere)
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .limit(INVENTORY_MOVES_PAGE_SIZE)
    .offset((page - 1) * INVENTORY_MOVES_PAGE_SIZE);

  return {
    summary: {
      low: counts?.low ?? 0,
      out: counts?.out ?? 0,
      reserved: counts?.reserved ?? 0,
      expiringBatches: batchCount.n,
    },
    restock: {
      total: counts?.low ?? 0,
      rows: restockRows.map(({ optionLabel, ...r }) => ({
        ...r,
        name: r.name ?? "",
        label: optionLabel?.ar ?? null,
        available: Number(r.available),
        threshold: Number(r.threshold),
      })),
    },
    batches: {
      total: batchCount.n,
      warningDays,
      rows: batchRows.map(({ optionLabel, ...r }) => ({
        ...r,
        name: r.name ?? "",
        label: optionLabel?.ar ?? null,
        expiryDate: r.expiryDate!,
        daysLeft: Number(r.daysLeft),
      })),
    },
    moves: {
      total: moveCount.n,
      page,
      pageCount,
      variant: variant
        ? { id: variant.id, name: variant.name ?? "", label: variant.optionLabel?.ar ?? null }
        : null,
      rows: moveRows.map(({ optionLabel, ...r }) => ({
        ...r,
        name: r.name ?? "",
        label: optionLabel?.ar ?? null,
      })),
    },
  };
}

/* ───────────────────────── الكتابة ───────────────────────── */

/**
 * تعديل يدوي: قفل الحجم، الموجود بعد التعديل ما بينزل تحت المحجوز (`STOCK_BELOW_RESERVED` —
 * والـ CHECK بالـ DB خط الدفاع الأخير)، وحركة بنوعها وسببها واسم الأدمن. بيرجع صفحات المتجر
 * اللي بتعرض حالة «متوفر» لهالمنتج.
 */
export async function adjustStock(adminId: string, input: StockAdjustInput) {
  const result = await db.transaction(async (tx) => {
    await lockVariants(tx, [input.variantId]);
    const [variant] = await tx
      .select({
        productId: productVariants.productId,
        onHand: productVariants.stockOnHand,
        reserved: productVariants.stockReserved,
      })
      .from(productVariants)
      .where(eq(productVariants.id, input.variantId));
    if (!variant) throw new InventoryError("VARIANT_NOT_FOUND");

    if (variant.onHand + input.quantity < variant.reserved) {
      throw new InventoryError("STOCK_BELOW_RESERVED", {
        reserved: variant.reserved,
        onHand: variant.onHand,
      });
    }

    const after = await applyStockMovement(tx, {
      variantId: input.variantId,
      type: input.type,
      onHandDelta: input.quantity,
      note: input.note,
      createdBy: adminId,
    });
    return { productId: variant.productId, after };
  });

  const [product] = await db
    .select({
      categoryId: products.categoryId,
      brandId: products.brandId,
      slug: productTranslations.slug,
    })
    .from(products)
    .leftJoin(
      productTranslations,
      and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "ar")),
    )
    .where(eq(products.id, result.productId));

  const paths = product
    ? await storefrontPaths({
        productId: result.productId,
        slugs: product.slug ? [product.slug] : [],
        categoryIds: [product.categoryId],
        brandIds: product.brandId ? [product.brandId] : [],
      })
    : [];
  return { ...result.after, paths };
}

export async function setBatchDepleted(batchId: number, depleted: boolean) {
  const updated = await db
    .update(stockBatches)
    .set({ isDepleted: depleted })
    .where(eq(stockBatches.id, batchId))
    .returning({ id: stockBatches.id });
  if (updated.length === 0) throw new InventoryError("BATCH_NOT_FOUND");
}
