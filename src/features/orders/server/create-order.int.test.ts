import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderStatusHistory } from "@/db/schema";
import { createOrder, OrderError } from "@/features/orders/server/create-order";
import {
  checkoutInput,
  cleanup,
  countMovements,
  createCatalog,
  ctx,
  getOrder,
  getStock,
  type Catalog,
} from "@/test/fixtures";

const catalogs: Catalog[] = [];

async function catalog(variants: { stock: number }[]) {
  const c = await createCatalog(variants);
  catalogs.push(c);
  return c;
}

afterAll(() => cleanup(catalogs));

describe("createOrder", () => {
  let c: Catalog;
  beforeAll(async () => {
    c = await catalog([{ stock: 10 }, { stock: 5 }]);
  });

  it("creates an awaiting_payment order, reserves stock and writes order_reserved + initial history", async () => {
    const [a, b] = c.variantIds;
    const order = await createOrder(
      await checkoutInput({
        items: [
          { variantId: a, quantity: 2 },
          { variantId: b, quantity: 1 },
        ],
      }),
      ctx,
    );

    expect(order.status).toBe("awaiting_payment");
    expect(order.duplicate).toBe(false);
    expect(order.paymentDueAt).toBeInstanceOf(Date);
    expect(await getStock(a)).toEqual({ onHand: 10, reserved: 2 });
    expect(await getStock(b)).toEqual({ onHand: 5, reserved: 1 });
    expect(await countMovements(order.orderId, "order_reserved")).toBe(2);

    const history = await db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.orderId));
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      fromStatus: null,
      toStatus: "awaiting_payment",
      source: "customer",
    });
  });

  it("بيرجّع الأحجام اللي نزل متاحها لعند حد المخزون القليل (مرة وحدة لكل نزول)", async () => {
    const { getSettings } = await import("@/features/settings/server/settings");
    const threshold = (await getSettings()).inventory.defaultLowStockThreshold;
    const low = await catalog([{ stock: threshold + 2 }, { stock: threshold + 10 }]);
    const [near, plenty] = low.variantIds;

    const first = await createOrder(
      await checkoutInput({
        items: [
          { variantId: near, quantity: 2 }, // threshold + 2 → threshold
          { variantId: plenty, quantity: 1 },
        ],
      }),
      ctx,
    );
    expect(first.lowStock).toEqual([
      expect.objectContaining({ variantId: near, available: threshold }),
    ]);

    // كان أصلاً عند الحد ← ما بينبّه مرة تانية
    const second = await createOrder(
      await checkoutInput({ items: [{ variantId: near, quantity: 1 }] }),
      ctx,
    );
    expect(second.lowStock).toEqual([]);
  });

  it("rejects quantity above available with OUT_OF_STOCK details", async () => {
    const [, b] = c.variantIds;
    const before = await getStock(b);
    const err = await createOrder(
      await checkoutInput({ items: [{ variantId: b, quantity: 20 }] }),
      ctx,
    ).catch((e) => e);

    expect(err).toBeInstanceOf(OrderError);
    expect(err.code).toBe("OUT_OF_STOCK");
    expect(err.details.outOfStock).toEqual([
      { variantId: b, requested: 20, available: before.onHand - before.reserved },
    ]);
    expect(await getStock(b)).toEqual(before);
  });

  it("expectedTotalTry مختلف ← PRICE_CHANGED بالإجمالي الصحيح، وما في طلب ولا حجز", async () => {
    const [a] = c.variantIds;
    const before = await getStock(a);
    const input = await checkoutInput({ items: [{ variantId: a, quantity: 1 }] });

    const err = await createOrder({ ...input, expectedTotalTry: 1 }, ctx).catch((e) => e);

    expect(err).toBeInstanceOf(OrderError);
    expect(err.code).toBe("PRICE_CHANGED");
    expect(err.details.expectedTotalTry).toBe(1);
    expect(err.details.totalTry).toBeGreaterThan(1);
    expect(await getStock(a)).toEqual(before);

    // الزبون بيأكّد بالإجمالي الجديد ← نفس المفتاح بينشئ الطلب
    const order = await createOrder({ ...input, expectedTotalTry: err.details.totalTry }, ctx);
    expect(order.totalTry).toBe(err.details.totalTry);
    expect(order.duplicate).toBe(false);
  });

  it("duplicate idempotencyKey returns the same order (duplicate=true) without reserving again", async () => {
    const [a] = c.variantIds;
    const input = await checkoutInput({ items: [{ variantId: a, quantity: 1 }] });
    const first = await createOrder(input, ctx);
    const stockAfterFirst = await getStock(a);

    const second = await createOrder(input, ctx);

    expect(second.duplicate).toBe(true);
    expect(second.orderId).toBe(first.orderId);
    expect(second.orderNumber).toBe(first.orderNumber);
    expect(await getStock(a)).toEqual(stockAfterFirst);
    expect(await countMovements(first.orderId, "order_reserved")).toBe(1);
  });

  it("two concurrent orders for the last unit: exactly one succeeds, the other gets OUT_OF_STOCK", async () => {
    const {
      variantIds: [v],
    } = await catalog([{ stock: 1 }]);
    const items = [{ variantId: v, quantity: 1 }];
    const [i1, i2] = await Promise.all([checkoutInput({ items }), checkoutInput({ items })]);

    const results = await Promise.allSettled([createOrder(i1, ctx), createOrder(i2, ctx)]);

    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(1);
    const reason = (failed[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(OrderError);
    expect(reason.code).toBe("OUT_OF_STOCK");

    expect(await getStock(v)).toEqual({ onHand: 1, reserved: 1 });
    const winner = (ok[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof createOrder>>>).value;
    expect((await getOrder(winner.orderId)).status).toBe("awaiting_payment");
  });
});
