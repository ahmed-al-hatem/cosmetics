import { randomInt, randomUUID } from "node:crypto";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  districts,
  orderItems,
  orderStatusHistory,
  orders,
  productTranslations,
  productVariants,
  products,
  stockMovementTypeEnum,
  stockMovements,
  users,
} from "@/db/schema";
import type { CheckoutInput } from "@/features/checkout/schemas";
import { applyStockMovement } from "@/features/inventory/server/movements";

/**
 * Fixtures لاختبارات التكامل (Neon branch الـ test).
 * الـ seed ما فيه منتجات، فكل ملف بينشئ بياناته وبينظفها بـ cleanup() بـ afterAll.
 */

const ISTANBUL = 34;

export type Catalog = {
  categoryId: number;
  productId: number;
  variantIds: number[];
};

/** مستخدم (أدمن افتراضياً) للـ actorId (FK على changed_by / created_by) */
export async function createTestUser(
  role: "admin" | "customer" = "admin",
  { banned = false }: { banned?: boolean } = {},
): Promise<string> {
  const id = `test-${randomUUID()}`;
  await db.insert(users).values({
    id,
    name: role === "admin" ? "Test Admin" : "Test Customer",
    email: `${id}@test.local`,
    role,
    banned,
  });
  return id;
}

/** تصنيف + منتج active + متغيرات. المخزون الأولي عبر حركة restock (مش UPDATE مباشر) */
export async function createCatalog(
  variants: { stock: number; priceUsdCents?: number }[],
): Promise<Catalog> {
  const suffix = randomUUID().slice(0, 8);
  const [category] = await db.insert(categories).values({}).returning({ id: categories.id });
  const [product] = await db
    .insert(products)
    .values({ categoryId: category.id, status: "active", hasVariants: variants.length > 1 })
    .returning({ id: products.id });
  // كل round trip لـ Neon ~175ms — الترجمة والمتغيرات بالتوازي، والمتغيرات بـ insert واحد
  const [, rows] = await Promise.all([
    db.insert(productTranslations).values({
      productId: product.id,
      locale: "ar",
      name: `منتج اختبار ${suffix}`,
      slug: `test-${suffix}`,
    }),
    db
      .insert(productVariants)
      .values(
        variants.map((v, i) => ({
          productId: product.id,
          isDefault: i === 0,
          sku: `TEST-${suffix}-${i}`,
          priceUsdCents: v.priceUsdCents ?? 1000,
          sortOrder: i,
        })),
      )
      .returning({ id: productVariants.id, sortOrder: productVariants.sortOrder }),
  ]);
  const variantIds = rows.sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id);

  // متغير لكل transaction بالتوازي — صفوف مختلفة، فما في تضارب أقفال
  await Promise.all(
    variants.map((v, i) =>
      v.stock > 0
        ? db.transaction((tx) =>
            applyStockMovement(tx, {
              variantId: variantIds[i],
              type: "restock",
              onHandDelta: v.stock,
              note: "fixture",
            }),
          )
        : null,
    ),
  );
  return { categoryId: category.id, productId: product.id, variantIds };
}

let istanbulDistrictId: number | undefined;

/** CheckoutInput صالح — رقم هاتف عشوائي لكل طلب حتى ما يصطدم بالـ rate limit */
export async function checkoutInput(opts: {
  items: { variantId: number; quantity: number }[];
  paymentMethod?: CheckoutInput["paymentMethod"];
  idempotencyKey?: string;
}): Promise<CheckoutInput> {
  if (istanbulDistrictId === undefined) {
    const [d] = await db
      .select({ id: districts.id })
      .from(districts)
      .where(eq(districts.provinceId, ISTANBUL))
      .limit(1);
    if (!d) throw new Error("No Istanbul districts — run pnpm db:test:reset");
    istanbulDistrictId = d.id;
  }
  return {
    idempotencyKey: opts.idempotencyKey ?? randomUUID(),
    turnstileToken: "test",
    items: opts.items,
    paymentMethod: opts.paymentMethod ?? "bank_transfer",
    customer: {
      fullName: "زبون اختبار",
      phone: `+90555${String(randomInt(0, 10_000_000)).padStart(7, "0")}`,
    },
    address: {
      kind: "new",
      fields: {
        provinceId: ISTANBUL,
        districtId: istanbulDistrictId,
        neighborhood: "Test Mah.",
        street: "Test Sok.",
        buildingNo: "1",
      },
      saveToAccount: false,
    },
    acceptTerms: true,
    acceptKvkk: true,
  };
}

export const ctx = { userId: null, clientIp: null };

/* ───────────────────────── Readers ───────────────────────── */

export async function getStock(variantId: number) {
  const [v] = await db
    .select({ onHand: productVariants.stockOnHand, reserved: productVariants.stockReserved })
    .from(productVariants)
    .where(eq(productVariants.id, variantId));
  return v;
}

export async function getSalesCount(productId: number) {
  const [p] = await db
    .select({ n: products.salesCount })
    .from(products)
    .where(eq(products.id, productId));
  return p.n;
}

export async function getOrder(orderId: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId));
  return o;
}

export async function countMovements(
  orderId: string,
  type?: (typeof stockMovementTypeEnum.enumValues)[number],
) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(stockMovements)
    .where(
      and(eq(stockMovements.orderId, orderId), type ? eq(stockMovements.type, type) : undefined),
    );
  return n;
}

export async function countHistory(orderId: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, orderId));
  return n;
}

/* ───────────────────────── Cleanup ───────────────────────── */

/** حذف كل شي أنشأه الملف — بالترتيب حسب الـ FKs */
export async function cleanup(catalogs: Catalog[], userIds: string[] = []) {
  const variantIds = catalogs.flatMap((c) => c.variantIds);
  if (variantIds.length) {
    const orderIds = (
      await db
        .selectDistinct({ id: orderItems.orderId })
        .from(orderItems)
        .where(inArray(orderItems.variantId, variantIds))
    ).map((r) => r.id);
    await db.delete(stockMovements).where(inArray(stockMovements.variantId, variantIds));
    if (orderIds.length) await db.delete(orders).where(inArray(orders.id, orderIds)); // cascade: items + history
  }
  const productIds = catalogs.map((c) => c.productId);
  if (productIds.length) await db.delete(products).where(inArray(products.id, productIds)); // cascade: variants + translations
  const categoryIds = catalogs.map((c) => c.categoryId);
  if (categoryIds.length) await db.delete(categories).where(inArray(categories.id, categoryIds));
  if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
}
