import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { exchangeRates, orderItems, orderStatusHistory, orders } from "@/db/schema";
import { applyStockMovement } from "@/features/inventory/server/movements";
import { cleanup, createCatalog, createTestUser, type Catalog } from "@/test/fixtures";

/**
 * نظرة عامة: كل رقم بيتقارن بنتيجة محسوبة من طلبات معروفة. الطلبات بتاريخ بـ 2001 (بعيد عن أي
 * بيانات تانية على branch الـ test)، و `now` ثابت هناك — فالفترات والأيام محددة بالضبط.
 * «يحتاج إجراء» و سعر الصرف حالة عامة، فبيتقارنوا باستعلام SQL مستقل.
 */
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T>(fn: T) => fn,
}));

const { loadOverview } = await import("./overview");

/** الجمعة 15 حزيران 2001، 15:00 بإسطنبول. يوم إسطنبول بيبدأ 2001-06-14T21:00Z */
const NOW = new Date("2001-06-15T12:00:00Z");
const HOUR = 3_600_000;

let admin: string;
let p1: Catalog;
let p2: Catalog;
const orderIds: Record<string, string> = {};

type Spec = {
  at: string;
  status: (typeof orders.$inferInsert)["status"];
  method?: (typeof orders.$inferInsert)["paymentMethod"];
  payment?: (typeof orders.$inferInsert)["paymentStatus"];
  total: number;
  usd?: number;
  dueAt?: Date;
  variantId: () => number;
  qty: number;
};

async function insertOrder(key: string, s: Spec) {
  const shipped = s.status === "shipped" || s.status === "delivered";
  const [o] = await db
    .insert(orders)
    .values({
      trackingToken: `test-${randomUUID()}`,
      status: s.status,
      paymentMethod: s.method ?? "bank_transfer",
      paymentStatus: s.payment ?? "pending",
      paymentDueAt: s.dueAt ?? null,
      customerName: "زبون اختبار",
      customerPhone: "+905550000000",
      shippingAddress: {
        fullName: "زبون اختبار",
        phone: "+905550000000",
        provinceId: 34,
        provinceName: "İstanbul",
        districtId: 1,
        districtName: "Test",
        neighborhood: "Test",
        street: "Test",
        buildingNo: "1",
      },
      shippingProvinceId: 34,
      exchangeRate: "30",
      subtotalTry: s.total,
      shippingTry: 0,
      totalTry: s.total,
      totalUsdCents: s.usd ?? 0,
      carrierName: shipped ? "Test" : null,
      trackingNumber: shipped ? "T1" : null,
      termsAcceptedAt: new Date(s.at),
      kvkkAcceptedAt: new Date(s.at),
      createdAt: new Date(s.at),
    })
    .returning({ id: orders.id });
  await db.insert(orderItems).values({
    orderId: o.id,
    variantId: s.variantId(),
    productId: s.variantId() === p1.variantIds[0] ? p1.productId : p2.productId,
    productName: "منتج اختبار",
    quantity: s.qty,
    unitPriceUsdCents: 100,
    unitPriceTry: Math.round(s.total / s.qty),
    lineTotalTry: s.total,
  });
  orderIds[key] = o.id;
}

const v1 = () => p1.variantIds[0];
const v2 = () => p2.variantIds[0];

beforeAll(async () => {
  admin = await createTestUser("admin");
  [p1, p2] = await Promise.all([createCatalog([{ stock: 100 }]), createCatalog([{ stock: 100 }])]);

  // اليوم (من 2001-06-14T21:00Z لحد NOW)
  await insertOrder("A", {
    at: "2001-06-15T10:00:00Z",
    status: "delivered",
    method: "cod",
    payment: "collect_on_delivery",
    total: 300,
    usd: 1000,
    variantId: v1,
    qty: 3,
  });
  await insertOrder("B", {
    at: "2001-06-15T11:00:00Z",
    status: "awaiting_payment",
    payment: "submitted",
    total: 200,
    usd: 600,
    variantId: v2,
    qty: 2,
  });
  await insertOrder("C", {
    at: "2001-06-15T09:00:00Z",
    status: "cancelled",
    total: 999,
    variantId: v2,
    qty: 5,
  });
  // بعد NOW ← ولا بأي فترة
  await insertOrder("late", {
    at: "2001-06-15T13:00:00Z",
    status: "new",
    method: "cod",
    total: 7000,
    variantId: v2,
    qty: 9,
  });
  // مبارح: E قبل الساعة 15:00 (بالمقارنة)، F الساعة 23:59 بإسطنبول (بالرسم بس، مش بالمقارنة)
  await insertOrder("E", {
    at: "2001-06-14T08:00:00Z",
    status: "processing",
    payment: "verified",
    total: 100,
    usd: 300,
    variantId: v1,
    qty: 1,
  });
  await insertOrder("F", {
    at: "2001-06-14T20:59:00Z",
    status: "new",
    method: "cod",
    payment: "collect_on_delivery",
    total: 50,
    variantId: v2,
    qty: 1,
  });
  // بآخر 7 أيام
  await insertOrder("G", {
    at: "2001-06-10T10:00:00Z",
    status: "shipped",
    payment: "verified",
    total: 400,
    variantId: v1,
    qty: 4,
  });
  // الأسبوع اللي قبل (ومن الـ 30 يوم)
  await insertOrder("H", {
    at: "2001-06-05T10:00:00Z",
    status: "delivered",
    payment: "verified",
    total: 1000,
    variantId: v2,
    qty: 10,
  });
  // برا كل الفترات — لـ «حجوزات تنتهي قريباً» بس
  await insertOrder("dueSoon", {
    at: "2001-05-01T10:00:00Z",
    status: "awaiting_payment",
    total: 10,
    dueAt: new Date(NOW.getTime() + HOUR),
    variantId: v2,
    qty: 1,
  });
  await insertOrder("dueLater", {
    at: "2001-05-01T10:00:00Z",
    status: "awaiting_payment",
    total: 10,
    dueAt: new Date(NOW.getTime() + 10 * HOUR),
    variantId: v2,
    qty: 1,
  });

  // نشاطات الأدمن: حالة طلب + حركة مخزون يدوية
  await db.insert(orderStatusHistory).values({
    orderId: orderIds.E,
    fromStatus: "new",
    toStatus: "processing",
    changedBy: admin,
    createdAt: sql`now() - interval '1 minute'`,
  });
  await db.transaction((tx) =>
    applyStockMovement(tx, {
      variantId: v1(),
      type: "restock",
      onHandDelta: 12,
      note: "اختبار النظرة العامة",
      createdBy: admin,
    }),
  );
});

afterAll(async () => {
  // الطلبات (والـ history تبعها) والحركات قبل المستخدم
  await cleanup([p1, p2], [admin]);
});

describe("loadOverview — today", () => {
  it("الأرقام: اليوم لهلق مقابل مبارح لنفس الساعة، بدون الملغى", async () => {
    const o = await loadOverview("today", NOW);
    expect(o.kpis.current).toEqual({
      salesTry: 500,
      salesUsdCents: 1600,
      orders: 2,
      averageTry: 250,
      paidRate: 50,
    });
    expect(o.kpis.previous).toEqual({
      salesTry: 100,
      salesUsdCents: 300,
      orders: 1,
      averageTry: 100,
      paidRate: 100,
    });
    expect(o.kpis.deltas).toEqual({ sales: 400, orders: 1, average: 150, paidRate: -50 });
  });

  it("المبيعات اليومية: 7 أيام إسطنبول، الساعة 23:59 بيومها", async () => {
    const o = await loadOverview("today", NOW);
    expect(o.daily).toEqual([
      { day: "2001-06-09", salesTry: 0, orders: 0 },
      { day: "2001-06-10", salesTry: 400, orders: 1 },
      { day: "2001-06-11", salesTry: 0, orders: 0 },
      { day: "2001-06-12", salesTry: 0, orders: 0 },
      { day: "2001-06-13", salesTry: 0, orders: 0 },
      { day: "2001-06-14", salesTry: 150, orders: 2 },
      { day: "2001-06-15", salesTry: 500, orders: 2 },
    ]);
  });

  it("الطلبات حسب الحالة: طلبات الفترة كلها (الملغى كمان)", async () => {
    const o = await loadOverview("today", NOW);
    const counts = Object.fromEntries(o.statuses.map((s) => [s.tab, s.n]));
    expect(counts).toEqual({
      review: 1,
      awaiting: 0,
      new: 0,
      processing: 0,
      shipped: 0,
      delivered: 1,
      cancelled: 1,
      returned: 0,
    });
  });

  it("الأكثر مبيعاً بآخر 7 أيام: بالقطع، بدون الملغى", async () => {
    const o = await loadOverview("today", NOW);
    expect(o.top).toEqual([
      { productId: p1.productId, name: expect.any(String), quantity: 8, revenueTry: 800 },
      { productId: p2.productId, name: expect.any(String), quantity: 3, revenueTry: 250 },
    ]);
    expect(o.top[0].name).toMatch(/^منتج اختبار /); // الاسم الحالي من الترجمة
  });
});

describe("loadOverview — week / month", () => {
  it("7 أيام مقابل الـ 7 اللي قبلها", async () => {
    const o = await loadOverview("week", NOW);
    expect(o.kpis.current).toMatchObject({ salesTry: 1050, orders: 5, paidRate: 60 });
    expect(o.kpis.previous).toMatchObject({ salesTry: 1000, orders: 1, paidRate: 100 });
    expect(o.kpis.deltas).toMatchObject({ sales: 5, orders: 4 });
    const counts = Object.fromEntries(o.statuses.map((s) => [s.tab, s.n]));
    expect(counts).toMatchObject({ processing: 1, new: 1, shipped: 1, cancelled: 1, review: 1 });
  });

  it("30 يوم", async () => {
    const o = await loadOverview("month", NOW);
    expect(o.kpis.current).toMatchObject({ salesTry: 2050, orders: 6, averageTry: 342 });
  });
});

describe("loadOverview — حالة عامة", () => {
  it("يحتاج إجراء = نفس استعلام SQL مستقل", async () => {
    const o = await loadOverview("today", NOW);
    const soon = new Date(NOW.getTime() + 6 * HOUR);
    const { rows } = await db.execute<{
      review: string;
      due_soon: string;
      new: string;
      processing: string;
    }>(sql`
      select
        count(*) filter (where status = 'awaiting_payment' and payment_status = 'submitted') as review,
        count(*) filter (where status = 'awaiting_payment' and payment_status <> 'submitted'
                           and payment_due_at <= ${soon}) as due_soon,
        count(*) filter (where status = 'new') as new,
        count(*) filter (where status = 'processing') as processing
      from orders`);
    expect(o.needsAction).toMatchObject({
      review: Number(rows[0].review),
      dueSoon: Number(rows[0].due_soon),
      new: Number(rows[0].new),
      processing: Number(rows[0].processing),
    });
    // الحجز اللي بينتهي بعد ساعة محسوب، واللي بعد 10 ساعات لأ
    expect(o.needsAction.dueSoon).toBeGreaterThanOrEqual(1);
    expect(o.needsAction.lowStock).toBeGreaterThanOrEqual(0);
  });

  it("سعر الصرف = آخر صف", async () => {
    const o = await loadOverview("today", NOW);
    const [latest] = await db
      .select({ usdToTry: exchangeRates.usdToTry })
      .from(exchangeRates)
      .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
      .limit(1);
    expect(o.rate?.usdToTry ?? null).toBe(latest?.usdToTry ?? null);
  });

  it("آخر النشاطات: تعديلات الأدمن بالاسم، الأحدث أول", async () => {
    const o = await loadOverview("today", NOW);
    const mine = o.activity.filter((a) => a.actor === "Test Admin");
    expect(mine.map((a) => a.kind)).toEqual(["stock", "status"]);
    expect(mine[0]).toMatchObject({ kind: "stock", type: "restock", delta: 12 });
    expect(mine[1]).toMatchObject({ kind: "status", from: "new", to: "processing" });
    const times = o.activity.map((a) => a.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
});
