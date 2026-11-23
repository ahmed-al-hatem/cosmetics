import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderStatusHistory, orders, paymentReceipts, users } from "@/db/schema";
import { createOrder } from "@/features/orders/server/create-order";
import {
  checkoutInput,
  cleanup,
  countHistory,
  createCatalog,
  createTestUser,
  ctx,
  getOrder,
  type Catalog,
} from "@/test/fixtures";

/**
 * أكشنات صفحة الطلب باللوحة: الجلسة وهمية (Better Auth بيقرأ الكوكي من headers())، بس المستخدمين
 * والطلبات والكتابة حقيقيين على Neon branch الـ test. الـ guard نفسه حقيقي.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidateTag: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { extendPaymentDueAction, reviewReceiptAction, transitionOrderAction } =
  await import("./admin-actions");
const { listAdminOrders, loadAdminOrder } = await import("./admin-orders");
const { revalidateTag } = await import("next/cache");

let catalog: Catalog;
let admin: string;
let bannedAdmin: string;
let customer: string;
let nextVariant = 0;

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
  catalog = await createCatalog(Array.from({ length: 12 }, () => ({ stock: 100 })));
});

afterAll(() => cleanup([catalog], [admin, bannedAdmin, customer]));

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

async function newOrder(paymentMethod: "bank_transfer" | "whatsapp" = "bank_transfer") {
  const variantId = catalog.variantIds[nextVariant++ % catalog.variantIds.length];
  const o = await createOrder(
    await checkoutInput({ items: [{ variantId, quantity: 1 }], paymentMethod }),
    ctx,
  );
  return o.orderId;
}

async function lastHistory(orderId: string) {
  const [h] = await db
    .select()
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, orderId))
    .orderBy(desc(orderStatusHistory.createdAt), desc(orderStatusHistory.id))
    .limit(1);
  return h;
}

/** إشعار معلّق (بدون R2 — المراجعة ما بتلمس التخزين) */
async function submitReceipt(orderId: string) {
  const [r] = await db
    .insert(paymentReceipts)
    .values({
      orderId,
      storageKey: `receipts/${orderId}/test.jpg`,
      mimeType: "image/jpeg",
      sizeBytes: 1000,
    })
    .returning({ id: paymentReceipts.id });
  await db.update(orders).set({ paymentStatus: "submitted" }).where(eq(orders.id, orderId));
  return r.id;
}

describe("الصلاحية", () => {
  it.each([
    ["بدون جلسة", "none", "UNAUTHORIZED"],
    ["زبون", "customer", "FORBIDDEN"],
    ["أدمن محظور", "banned", "FORBIDDEN"],
  ] as const)("%s ← %s وما بينكتب شي", async (_label, who, code) => {
    const userId = { none: null, customer, banned: bannedAdmin }[who];
    const orderId = await newOrder();
    const before = await countHistory(orderId);
    await loginAs(userId);

    const results = await Promise.all([
      transitionOrderAction({ orderId, to: "cancelled", reason: "x" }),
      extendPaymentDueAction({ orderId, hours: 24 }),
      reviewReceiptAction({ receiptId: 1, decision: "approve" }),
    ]);
    for (const r of results) expect(r).toEqual({ ok: false, code });

    expect((await getOrder(orderId)).status).toBe("awaiting_payment");
    expect(await countHistory(orderId)).toBe(before);
  });

  it("الصلاحية قبل Zod: غير الأدمن ما بيشوف أخطاء الحقول", async () => {
    await loginAs(customer);
    expect(await transitionOrderAction({})).toEqual({ ok: false, code: "FORBIDDEN" });
  });
});

describe("انتقالات الحالة", () => {
  it("المسار كامل: كل انتقال بيكتب السجل باسم الأدمن", async () => {
    vi.mocked(revalidateTag).mockClear();
    await loginAs(admin);
    const orderId = await newOrder();

    expect(await transitionOrderAction({ orderId, to: "new" })).toEqual({
      ok: true,
      data: undefined,
    });
    let o = await getOrder(orderId);
    expect(o).toMatchObject({ status: "new", paymentStatus: "verified" });
    expect(await lastHistory(orderId)).toMatchObject({
      fromStatus: "awaiting_payment",
      toStatus: "new",
      changedBy: admin,
      source: "admin",
    });

    expect((await transitionOrderAction({ orderId, to: "processing" })).ok).toBe(true);
    expect(await lastHistory(orderId)).toMatchObject({ toStatus: "processing", changedBy: admin });

    // الشحن بدون رقم تتبع ← INVALID_INPUT وما بيتغيّر شي
    const noTracking = await transitionOrderAction({
      orderId,
      to: "shipped",
      carrierName: "Aras Kargo",
      trackingNumber: "  ",
    });
    expect(noTracking).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    expect((await getOrder(orderId)).status).toBe("processing");

    expect(
      (
        await transitionOrderAction({
          orderId,
          to: "shipped",
          carrierName: " Aras Kargo ",
          trackingNumber: " TRK-1 ",
        })
      ).ok,
    ).toBe(true);
    o = await getOrder(orderId);
    expect(o).toMatchObject({
      status: "shipped",
      carrierName: "Aras Kargo",
      trackingNumber: "TRK-1",
    });
    expect(await lastHistory(orderId)).toMatchObject({ toStatus: "shipped", changedBy: admin });

    expect((await transitionOrderAction({ orderId, to: "delivered" })).ok).toBe(true);
    expect((await transitionOrderAction({ orderId, to: "returned", restock: false })).ok).toBe(
      true,
    );
    expect(await lastHistory(orderId)).toMatchObject({ toStatus: "returned", changedBy: admin });
    // تأكيد، تجهيز، شحن، تسليم، إرجاع تالف: المتاح ما تغيّر ← الكتالوج ما بيتجدّد
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("انتقال مش مسموح ← INVALID_TRANSITION", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    expect(await transitionOrderAction({ orderId, to: "delivered" })).toMatchObject({
      ok: false,
      code: "INVALID_TRANSITION",
    });
  });

  it("الإلغاء بدون سبب ← INVALID_INPUT؛ مع السبب ← ملغى والسبب بالسجل", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    expect(await transitionOrderAction({ orderId, to: "cancelled", reason: " " })).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });
    vi.mocked(revalidateTag).mockClear();
    expect(
      (await transitionOrderAction({ orderId, to: "cancelled", reason: "طلب الزبون" })).ok,
    ).toBe(true);
    // الحجز انفك ← صفحات الكتالوج (متوفر/نفد) بتتجدّد بالخلفية
    expect(revalidateTag).toHaveBeenCalledWith("catalog", "max");
    expect(await getOrder(orderId)).toMatchObject({
      status: "cancelled",
      cancelReason: "طلب الزبون",
    });
    expect(await lastHistory(orderId)).toMatchObject({
      toStatus: "cancelled",
      changedBy: admin,
      note: "طلب الزبون",
    });
  });

  it("تأكيد طلب واتساب بدون paymentStatus ← PAYMENT_STATUS_REQUIRED", async () => {
    await loginAs(admin);
    const orderId = await newOrder("whatsapp");
    expect(await transitionOrderAction({ orderId, to: "new" })).toMatchObject({
      ok: false,
      code: "PAYMENT_STATUS_REQUIRED",
    });
    expect(
      (
        await transitionOrderAction({
          orderId,
          to: "new",
          paymentStatus: "collect_on_delivery",
        })
      ).ok,
    ).toBe(true);
    expect(await getOrder(orderId)).toMatchObject({
      status: "new",
      paymentStatus: "collect_on_delivery",
    });
  });
});

describe("المهلة", () => {
  it("تمديد 24 ساعة بيسجّل الأدمن", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    const before = Date.now();
    expect((await extendPaymentDueAction({ orderId, hours: 24 })).ok).toBe(true);
    const o = await getOrder(orderId);
    expect(o.paymentDueAt!.getTime()).toBeGreaterThanOrEqual(before + 24 * 3_600_000 - 1000);
    expect(await lastHistory(orderId)).toMatchObject({
      toStatus: "awaiting_payment",
      changedBy: admin,
    });
  });
});

describe("مراجعة الإشعار", () => {
  it("الرفض بدون سبب ← INVALID_INPUT وما بيتغيّر شي", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    const receiptId = await submitReceipt(orderId);

    for (const reason of [undefined, "", "   "]) {
      expect(await reviewReceiptAction({ receiptId, decision: "reject", reason })).toMatchObject({
        ok: false,
        code: "INVALID_INPUT",
      });
    }
    const [r] = await db.select().from(paymentReceipts).where(eq(paymentReceipts.id, receiptId));
    expect(r.review).toBe("pending");
    expect((await getOrder(orderId)).paymentStatus).toBe("submitted");
  });

  it("الرفض مع السبب: الإشعار والطلب والسجل باسم الأدمن", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    const receiptId = await submitReceipt(orderId);

    expect(
      (await reviewReceiptAction({ receiptId, decision: "reject", reason: "المبلغ ناقص" })).ok,
    ).toBe(true);
    const [r] = await db.select().from(paymentReceipts).where(eq(paymentReceipts.id, receiptId));
    expect(r).toMatchObject({
      review: "rejected",
      reviewedBy: admin,
      rejectionReason: "المبلغ ناقص",
    });
    expect(await getOrder(orderId)).toMatchObject({
      status: "awaiting_payment",
      paymentStatus: "rejected",
    });
    expect(await lastHistory(orderId)).toMatchObject({ changedBy: admin, source: "admin" });
  });

  it("الاعتماد ← جديد ومدفوع، والسجل باسم الأدمن", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    const receiptId = await submitReceipt(orderId);

    expect((await reviewReceiptAction({ receiptId, decision: "approve" })).ok).toBe(true);
    expect(await getOrder(orderId)).toMatchObject({ status: "new", paymentStatus: "verified" });
    expect(await lastHistory(orderId)).toMatchObject({ toStatus: "new", changedBy: admin });
    expect(await reviewReceiptAction({ receiptId, decision: "approve" })).toMatchObject({
      ok: false,
    });
  });
});

describe("قراءات اللوحة", () => {
  it("البحث برقم الطلب والتبويب، وتفاصيل الطلب مع اسم الأدمن بالسجل", async () => {
    await loginAs(admin);
    const orderId = await newOrder();
    const receiptId = await submitReceipt(orderId);
    const { orderNumber } = await getOrder(orderId);
    console.time("list");

    const list = await listAdminOrders({
      tab: "review",
      q: `SK-${orderNumber}`,
      pay: "all",
      page: 1,
    });
    expect(list.rows.map((r) => r.id)).toEqual([orderId]);
    expect(list.tabCounts.review).toBe(1);
    expect(list.tabCounts.all).toBe(1);

    console.timeEnd("list");
    const other = await listAdminOrders({ tab: "new", q: `${orderNumber}`, pay: "all", page: 1 });
    expect(other.rows).toEqual([]);

    await reviewReceiptAction({ receiptId, decision: "reject", reason: "صورة غير واضحة" });
    const detail = await loadAdminOrder(orderNumber, admin);
    expect(detail?.receipts[0]).toMatchObject({
      review: "rejected",
      reviewerName: "Test Admin",
      url: null,
    });
    expect(detail?.history[0]).toMatchObject({ actorName: "Test Admin", source: "admin" });
    expect(await loadAdminOrder(999_999_999, admin)).toBeNull();
  }, 90_000);

  it("فلتر الدفع", async () => {
    const orderId = await newOrder("whatsapp");
    const { orderNumber } = await getOrder(orderId);
    const bank = await listAdminOrders({
      tab: "all",
      q: String(orderNumber),
      pay: "bank_transfer",
      page: 1,
    });
    expect(bank.rows).toEqual([]);
    const wa = await listAdminOrders({
      tab: "awaiting",
      q: String(orderNumber),
      pay: "whatsapp",
      page: 1,
    });
    expect(wa.rows.map((r) => r.id)).toEqual([orderId]);
  });
});
