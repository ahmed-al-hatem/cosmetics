import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderStatusEnum, orderStatusHistory, orders, products, stockMovements } from "@/db/schema";
import { ORDER_TRANSITIONS } from "@/features/orders/status";
import { createOrder } from "@/features/orders/server/create-order";
import { expireOverdueOrders } from "@/features/orders/server/expire";
import {
  extendPaymentDue,
  transitionOrder,
  TransitionError,
  type OrderStatus,
  type TransitionOpts,
} from "@/features/orders/server/transition";
import {
  checkoutInput,
  cleanup,
  countHistory,
  countMovements,
  createCatalog,
  createTestUser,
  ctx,
  getOrder,
  getSalesCount,
  getStock,
  type Catalog,
} from "@/test/fixtures";

/* ───────────────────────── Setup ───────────────────────── */

const catalogs: Catalog[] = [];
let admin: string;
/**
 * متغيرات بمخزون كبير للطلبات اللي ما بيهمنا مخزونها (المصفوفة، التحقق…).
 * كل طلب بياخد متغير مختلف بالدور: createOrder بيقفل المتغير (FOR UPDATE)،
 * فلو كل الاختبارات المتزامنة على متغير واحد بيستنّوا بعض.
 */
let bulk: Catalog;
let bulkNext = 0;
const nextBulk = () => bulk.variantIds[bulkNext++ % bulk.variantIds.length];

beforeAll(async () => {
  admin = await createTestUser();
  bulk = await catalog(Array.from({ length: 24 }, () => ({ stock: 500 })));
});

afterAll(() => cleanup(catalogs, [admin]));

async function catalog(variants: { stock: number }[]) {
  const c = await createCatalog(variants);
  catalogs.push(c);
  return c;
}

const STEP_OPTS = (): TransitionOpts => ({
  actorId: admin,
  carrierName: "Yurtiçi Kargo",
  trackingNumber: "TRK-123456",
  cancelReason: "اختبار",
});

/** المسار من awaiting_payment لكل حالة */
const PATH_TO: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: [],
  new: ["new"],
  processing: ["new", "processing"],
  shipped: ["new", "processing", "shipped"],
  delivered: ["new", "processing", "shipped", "delivered"],
  cancelled: ["cancelled"],
  returned: ["new", "processing", "shipped", "returned"],
};

async function newOrder(
  items: { variantId: number; quantity: number }[] = [{ variantId: nextBulk(), quantity: 1 }],
  paymentMethod: "bank_transfer" | "whatsapp" = "bank_transfer",
) {
  const o = await createOrder(await checkoutInput({ items, paymentMethod }), ctx);
  return o.orderId;
}

async function orderIn(status: OrderStatus, items?: { variantId: number; quantity: number }[]) {
  const id = await newOrder(items);
  for (const step of PATH_TO[status]) await transitionOrder(id, step, STEP_OPTS());
  return id;
}

async function lastHistory(orderId: string) {
  const [h] = await db
    .select()
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, orderId))
    .orderBy(desc(orderStatusHistory.id))
    .limit(1);
  return h;
}

async function expectCode(p: Promise<unknown>, code: string) {
  const err: unknown = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(TransitionError);
  expect((err as TransitionError).code).toBe(code);
}

const STATUSES = orderStatusEnum.enumValues;
const ALLOWED = STATUSES.flatMap((from) =>
  ORDER_TRANSITIONS[from].map((to) => [from, to] as const),
);
const FORBIDDEN = STATUSES.flatMap((from) =>
  STATUSES.filter((to) => !ORDER_TRANSITIONS[from].includes(to)).map((to) => [from, to] as const),
);

/* ───────────────────────── transitionOrder ───────────────────────── */

describe("transitionOrder", () => {
  describe("transition matrix", () => {
    it("covers every pair of statuses", () => {
      expect(ALLOWED).toHaveLength(9);
      expect(ALLOWED.length + FORBIDDEN.length).toBe(STATUSES.length ** 2);
    });

    // الاختبارات هون concurrent: البطء من latency الشبكة لـ Neon، مش من الداتابيز.
    // كل انتقال مسموح إله طلبه الخاص، فما في تداخل بالحالة.
    it.concurrent.for(ALLOWED)("allows %s → %s", async ([from, to], { expect }) => {
      const id = await orderIn(from);
      const updated = await transitionOrder(id, to, STEP_OPTS());
      expect(updated.status).toBe(to);
      expect((await getOrder(id)).status).toBe(to);
    });

    /** طلب مشترك لكل حالة مصدر + صورته قبل أي محاولة ممنوعة */
    const shared = new Map<
      OrderStatus,
      {
        id: string;
        order: Awaited<ReturnType<typeof getOrder>>;
        history: number;
        movements: number;
      }
    >();
    beforeAll(async () => {
      await Promise.all(
        STATUSES.map(async (s) => {
          const id = await orderIn(s);
          const [order, history, movements] = await Promise.all([
            getOrder(id),
            countHistory(id),
            countMovements(id),
          ]);
          shared.set(s, { id, order, history, movements });
        }),
      );
    }, 120_000);

    // الانتقال الممنوع بيرجع rollback، فكل المحاولات على نفس الطلب ممكن تمشي بالتوازي
    it.concurrent.for(FORBIDDEN)(
      "rejects %s → %s with INVALID_TRANSITION and leaves the order untouched",
      async ([from, to], { expect }) => {
        const s = shared.get(from)!;
        const err: unknown = await transitionOrder(s.id, to, STEP_OPTS()).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(TransitionError);
        expect((err as TransitionError).code).toBe("INVALID_TRANSITION");

        const [order, history, movements] = await Promise.all([
          getOrder(s.id),
          countHistory(s.id),
          countMovements(s.id),
        ]);
        expect(order).toEqual(s.order);
        expect(history).toBe(s.history);
        expect(movements).toBe(s.movements);
      },
    );
  });

  describe("stock through the full lifecycle", () => {
    let c: Catalog;
    let a: number;
    let b: number;
    let id: string;

    beforeAll(async () => {
      c = await catalog([{ stock: 10 }, { stock: 5 }]);
      [a, b] = c.variantIds;
    });

    it("createOrder reserves: onHand unchanged, reserved += qty", async () => {
      id = await newOrder([
        { variantId: a, quantity: 2 },
        { variantId: b, quantity: 1 },
      ]);
      expect(await getStock(a)).toEqual({ onHand: 10, reserved: 2 });
      expect(await getStock(b)).toEqual({ onHand: 5, reserved: 1 });
    });

    it("→ new keeps stock, sets paymentStatus=verified and clears paymentDueAt", async () => {
      expect((await getOrder(id)).paymentDueAt).not.toBeNull();
      const o = await transitionOrder(id, "new", { actorId: admin });
      expect(o.paymentStatus).toBe("verified");
      expect(o.paymentDueAt).toBeNull();
      expect(await getStock(a)).toEqual({ onHand: 10, reserved: 2 });
      expect(await getStock(b)).toEqual({ onHand: 5, reserved: 1 });
    });

    it("→ processing keeps stock", async () => {
      await transitionOrder(id, "processing", { actorId: admin });
      expect(await getStock(a)).toEqual({ onHand: 10, reserved: 2 });
      expect(await getStock(b)).toEqual({ onHand: 5, reserved: 1 });
    });

    it("→ shipped decrements onHand and reserved, stores carrier/tracking/shippedAt", async () => {
      const o = await transitionOrder(id, "shipped", {
        actorId: admin,
        carrierName: " Aras Kargo ",
        trackingNumber: " AR-1 ",
      });
      expect(o).toMatchObject({ carrierName: "Aras Kargo", trackingNumber: "AR-1" });
      expect(o.shippedAt).toBeInstanceOf(Date);
      expect(await getStock(a)).toEqual({ onHand: 8, reserved: 0 });
      expect(await getStock(b)).toEqual({ onHand: 4, reserved: 0 });
    });

    it("→ delivered keeps stock, sets deliveredAt and increments products.salesCount", async () => {
      const before = await getSalesCount(c.productId);
      const o = await transitionOrder(id, "delivered", { actorId: admin });
      expect(o.deliveredAt).toBeInstanceOf(Date);
      expect(await getSalesCount(c.productId)).toBe(before + 3);
      expect(await getStock(a)).toEqual({ onHand: 8, reserved: 0 });
      expect(await getStock(b)).toEqual({ onHand: 4, reserved: 0 });
    });

    it("→ returned from delivered (restock default) increments onHand and decrements salesCount", async () => {
      const before = await getSalesCount(c.productId);
      await transitionOrder(id, "returned", { actorId: admin });
      expect(await getStock(a)).toEqual({ onHand: 10, reserved: 0 });
      expect(await getStock(b)).toEqual({ onHand: 5, reserved: 0 });
      expect(await getSalesCount(c.productId)).toBe(before - 3);
    });

    it("writes 6 stock_movements and 6 order_status_history rows for the full path", async () => {
      expect(await countMovements(id)).toBe(6);
      expect(await countMovements(id, "order_reserved")).toBe(2);
      expect(await countMovements(id, "order_shipped")).toBe(2);
      expect(await countMovements(id, "order_returned")).toBe(2);
      expect(await countHistory(id)).toBe(6);
    });
  });

  describe("awaiting_payment → new by payment method", () => {
    it.concurrent(
      "rejects a whatsapp order without paymentStatus (PAYMENT_STATUS_REQUIRED)",
      async () => {
        const id = await newOrder(undefined, "whatsapp");
        await expectCode(transitionOrder(id, "new", { actorId: admin }), "PAYMENT_STATUS_REQUIRED");
        expect((await getOrder(id)).status).toBe("awaiting_payment");
      },
    );

    it.concurrent.for(["verified", "collect_on_delivery"] as const)(
      "stores the chosen paymentStatus=%s for a whatsapp order",
      async (paymentStatus) => {
        const id = await newOrder(undefined, "whatsapp");
        const o = await transitionOrder(id, "new", { actorId: admin, paymentStatus });
        expect(o.paymentStatus).toBe(paymentStatus);
        expect(o.paymentDueAt).toBeNull();
      },
    );
  });

  // الاختبارات هون concurrent: كل اختبار إله متغيره الخاص (منشأ مسبقاً بالتوازي)،
  // فالمقارنات الدقيقة للمخزون ما بتتأثر ببعض
  describe("cancel", () => {
    const FROM = ["awaiting_payment", "new", "processing"] as const;
    const variant = new Map<string, number>();
    beforeAll(async () => {
      const cs = await Promise.all([...FROM, "no-reason"].map(() => catalog([{ stock: 7 }])));
      [...FROM, "no-reason"].forEach((k, i) => variant.set(k, cs[i].variantIds[0]));
    });

    it.concurrent.for(FROM)("cancel from %s releases the reservation", async (from, { expect }) => {
      const v = variant.get(from)!;
      const id = await orderIn(from, [{ variantId: v, quantity: 3 }]);
      expect(await getStock(v)).toEqual({ onHand: 7, reserved: 3 });

      const o = await transitionOrder(id, "cancelled", {
        actorId: admin,
        cancelReason: "طلب الزبون",
      });

      expect(o.cancelReason).toBe("طلب الزبون");
      expect(o.cancelledAt).toBeInstanceOf(Date);
      expect(await getStock(v)).toEqual({ onHand: 7, reserved: 0 });
      expect(await countMovements(id, "order_released")).toBe(1);
      expect((await lastHistory(id)).note).toBe("طلب الزبون");
    });

    it.concurrent(
      "rejects cancel without cancelReason (CANCEL_REASON_REQUIRED), stock unchanged",
      async ({ expect }) => {
        const v = variant.get("no-reason")!;
        const id = await newOrder([{ variantId: v, quantity: 1 }]);
        const before = await getStock(v);
        await expectCode(
          transitionOrder(id, "cancelled", { actorId: admin }),
          "CANCEL_REASON_REQUIRED",
        );
        await expectCode(
          transitionOrder(id, "cancelled", { actorId: admin, cancelReason: "   " }),
          "CANCEL_REASON_REQUIRED",
        );
        expect(await getStock(v)).toEqual(before);
        expect((await getOrder(id)).status).toBe("awaiting_payment");
      },
    );
  });

  // المحاولات الممنوعة بترجع rollback → ممكن تمشي بالتوازي على نفس الطلب
  describe("shipped validation", () => {
    let id: string;
    beforeAll(async () => {
      id = await orderIn("processing");
    });

    it.concurrent("rejects shipped without trackingNumber (TRACKING_REQUIRED)", async () => {
      await expectCode(
        transitionOrder(id, "shipped", { actorId: admin, carrierName: "Aras" }),
        "TRACKING_REQUIRED",
      );
    });

    it.concurrent("rejects shipped without carrierName (TRACKING_REQUIRED)", async () => {
      await expectCode(
        transitionOrder(id, "shipped", { actorId: admin, trackingNumber: "T1" }),
        "TRACKING_REQUIRED",
      );
    });

    it.concurrent("rejects whitespace-only carrier/tracking", async () => {
      await expectCode(
        transitionOrder(id, "shipped", { actorId: admin, carrierName: "  ", trackingNumber: " " }),
        "TRACKING_REQUIRED",
      );
      expect((await getOrder(id)).status).toBe("processing");
      expect(await countMovements(id, "order_shipped")).toBe(0);
    });
  });

  describe("returned", () => {
    let cs: Catalog[];
    beforeAll(async () => {
      cs = await Promise.all([1, 2, 3].map(() => catalog([{ stock: 4 }])));
    });

    it.concurrent(
      "restock=false leaves onHand unchanged and logs a zero-delta order_returned movement with note",
      async () => {
        const [v] = cs[0].variantIds;
        const id = await orderIn("delivered", [{ variantId: v, quantity: 2 }]);
        expect(await getStock(v)).toEqual({ onHand: 2, reserved: 0 });

        await transitionOrder(id, "returned", { actorId: admin, restock: false });

        expect(await getStock(v)).toEqual({ onHand: 2, reserved: 0 });
        const [m] = await db
          .select()
          .from(stockMovements)
          .where(and(eq(stockMovements.orderId, id), eq(stockMovements.type, "order_returned")));
        expect(m).toMatchObject({ onHandDelta: 0, reservedDelta: 0, note: "مرتجع غير قابل للبيع" });
      },
    );

    it.concurrent(
      "returned from shipped with restock adds onHand back and leaves salesCount unchanged",
      async () => {
        const c = cs[1];
        const [v] = c.variantIds;
        const id = await orderIn("shipped", [{ variantId: v, quantity: 2 }]);
        const sales = await getSalesCount(c.productId);
        expect(await getStock(v)).toEqual({ onHand: 2, reserved: 0 });

        await transitionOrder(id, "returned", { actorId: admin });

        expect(await getStock(v)).toEqual({ onHand: 4, reserved: 0 });
        expect(await getSalesCount(c.productId)).toBe(sales);
      },
    );

    it.concurrent("returned from delivered never drops salesCount below zero", async () => {
      const c = cs[2];
      const [v] = c.variantIds;
      const id = await orderIn("delivered", [{ variantId: v, quantity: 2 }]);
      // محاكاة عدّاد أقل من الكمية (مثلاً تصفير يدوي) — مش مخزون، فـ UPDATE مباشر مسموح
      await db.update(products).set({ salesCount: 1 }).where(eq(products.id, c.productId));

      await transitionOrder(id, "returned", { actorId: admin });

      expect(await getSalesCount(c.productId)).toBe(0);
    });
  });

  describe("history", () => {
    it.concurrent("records source=admin and changedBy when actorId is given", async () => {
      const id = await newOrder();
      await transitionOrder(id, "new", { actorId: admin, note: "تم استلام الحوالة" });
      expect(await lastHistory(id)).toMatchObject({
        fromStatus: "awaiting_payment",
        toStatus: "new",
        changedBy: admin,
        source: "admin",
        note: "تم استلام الحوالة",
      });
    });

    it.concurrent("records source=system when actorId is null", async () => {
      const id = await newOrder();
      await transitionOrder(id, "cancelled", { actorId: null, cancelReason: "نظام" });
      expect(await lastHistory(id)).toMatchObject({
        fromStatus: "awaiting_payment",
        toStatus: "cancelled",
        changedBy: null,
        source: "system",
      });
    });
  });

  describe("concurrency", () => {
    let c: Catalog;
    beforeAll(async () => {
      c = await catalog([{ stock: 6 }, { stock: 6 }]);
    });

    it("two simultaneous cancels release the reservation exactly once", async () => {
      const [a, b] = c.variantIds;
      const id = await newOrder([
        { variantId: a, quantity: 2 },
        { variantId: b, quantity: 3 },
      ]);

      const results = await Promise.allSettled([
        transitionOrder(id, "cancelled", { actorId: admin, cancelReason: "1" }),
        transitionOrder(id, "cancelled", { actorId: admin, cancelReason: "2" }),
      ]);

      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(TransitionError);
      expect(rejected[0].reason.code).toBe("INVALID_TRANSITION");

      expect(await getStock(a)).toEqual({ onHand: 6, reserved: 0 });
      expect(await getStock(b)).toEqual({ onHand: 6, reserved: 0 });
      expect(await countMovements(id, "order_released")).toBe(2);
      expect(await countHistory(id)).toBe(2);
    });
  });

  it("throws ORDER_NOT_FOUND for an unknown id", async () => {
    await expectCode(transitionOrder(randomUUID(), "new", { actorId: admin }), "ORDER_NOT_FOUND");
  });
});

/* ───────────────────────── extendPaymentDue ───────────────────────── */

describe("extendPaymentDue", () => {
  it.concurrent("sets paymentDueAt to now + hours and logs a history note", async () => {
    const id = await newOrder();
    const t0 = Date.now();
    const o = await extendPaymentDue(id, 24, admin);
    const t1 = Date.now();

    const due = o.paymentDueAt!.getTime();
    expect(due).toBeGreaterThanOrEqual(t0 + 24 * 3_600_000 - 1000);
    expect(due).toBeLessThanOrEqual(t1 + 24 * 3_600_000 + 1000);
    expect(await lastHistory(id)).toMatchObject({
      fromStatus: "awaiting_payment",
      toStatus: "awaiting_payment",
      changedBy: admin,
      source: "admin",
      note: "تمديد مهلة الدفع 24 ساعة",
    });
  });

  it.concurrent("null disables auto-cancel (paymentDueAt = null)", async () => {
    const id = await newOrder();
    const o = await extendPaymentDue(id, null, admin);
    expect(o.paymentDueAt).toBeNull();
    expect((await lastHistory(id)).note).toBe("إيقاف الإلغاء التلقائي");
  });

  it.concurrent("rejects orders not in awaiting_payment (NOT_AWAITING_PAYMENT)", async () => {
    const id = await orderIn("new");
    await expectCode(extendPaymentDue(id, 24, admin), "NOT_AWAITING_PAYMENT");
  });

  it.concurrent("rejects non-positive or fractional hours (INVALID_HOURS)", async () => {
    const id = await newOrder();
    for (const h of [0, -5, 1.5]) await expectCode(extendPaymentDue(id, h, admin), "INVALID_HOURS");
  });
});

/* ───────────────────────── expireOverdueOrders ───────────────────────── */

describe("expireOverdueOrders", () => {
  let v: number;
  let overdue: string;
  let submitted: string;
  let noDue: string;

  beforeAll(async () => {
    ({
      variantIds: [v],
    } = await catalog([{ stock: 10 }]));
    const items = [{ variantId: v, quantity: 1 }];
    [overdue, submitted, noDue] = await Promise.all([
      newOrder(items),
      newOrder(items),
      newOrder(items),
    ]);

    const past = new Date(Date.now() - 3_600_000);
    // تأخير المهلة يدوياً — حقول الطلب، مش مخزون
    await db.update(orders).set({ paymentDueAt: past }).where(eq(orders.id, overdue));
    await db
      .update(orders)
      .set({ paymentDueAt: past, paymentStatus: "submitted" })
      .where(eq(orders.id, submitted));
    await extendPaymentDue(noDue, null, admin);

    expect(await getStock(v)).toEqual({ onHand: 10, reserved: 3 });
    await expireOverdueOrders(new Date());
  });

  it("cancels an overdue order and releases its reservation", async () => {
    const o = await getOrder(overdue);
    expect(o.status).toBe("cancelled");
    expect(o.cancelledAt).toBeInstanceOf(Date);
    expect(await countMovements(overdue, "order_released")).toBe(1);
    expect(await lastHistory(overdue)).toMatchObject({ toStatus: "cancelled", source: "system" });
    // 3 محجوزة − 1 مفكوكة
    expect(await getStock(v)).toEqual({ onHand: 10, reserved: 2 });
  });

  it("does not touch overdue orders with paymentStatus = submitted", async () => {
    expect((await getOrder(submitted)).status).toBe("awaiting_payment");
    expect(await countMovements(submitted, "order_released")).toBe(0);
  });

  it("does not touch orders with paymentDueAt = null", async () => {
    const o = await getOrder(noDue);
    expect(o.status).toBe("awaiting_payment");
    expect(o.paymentDueAt).toBeNull();
    expect(await countMovements(noDue, "order_released")).toBe(0);
  });
});
