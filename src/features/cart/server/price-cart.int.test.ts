import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, productVariants, products } from "@/db/schema";
import { createOrder } from "@/features/orders/server/create-order";
import { priceCartAction } from "@/features/cart/server/actions";
import { priceCart } from "@/features/cart/server/price-cart";
import {
  checkoutInput,
  cleanup,
  createCatalog,
  ctx,
  getOrder,
  type Catalog,
} from "@/test/fixtures";

const catalogs: Catalog[] = [];

async function catalog(variants: { stock: number; priceUsdCents?: number }[]) {
  const c = await createCatalog(variants);
  catalogs.push(c);
  return c;
}

afterAll(() => cleanup(catalogs));

describe("priceCart", () => {
  let c: Catalog;
  beforeAll(async () => {
    // أسعار بكسور حتى التقريب لكل قطعة يبان
    c = await catalog([
      { stock: 10, priceUsdCents: 1234 },
      { stock: 10, priceUsdCents: 999 },
    ]);
  });

  it("أسعار الليرة والدولار مطابقة لـ createOrder بنفس البنود وسعر الصرف", async () => {
    const [a, b] = c.variantIds;
    const items = [
      { variantId: a, quantity: 3 },
      { variantId: b, quantity: 2 },
    ];

    const cart = await priceCart(items);
    const order = await createOrder(await checkoutInput({ items }), ctx);
    const saved = await getOrder(order.orderId);
    const rows = await db.select().from(orderItems).where(eq(orderItems.orderId, order.orderId));
    const byVariant = new Map(rows.map((r) => [r.variantId, r]));

    expect(cart.unavailable).toEqual([]);
    expect(cart.reduced).toEqual([]);
    expect(cart.lines.map((l) => l.variantId)).toEqual([a, b]);
    for (const line of cart.lines) {
      const row = byVariant.get(line.variantId)!;
      expect(line.quantity).toBe(row.quantity);
      expect(line.unitPriceTry).toBe(row.unitPriceTry);
      expect(line.lineTotalTry).toBe(row.lineTotalTry);
      expect(line.unitPriceUsdCents).toBe(row.unitPriceUsdCents);
      expect(line.lineUsdCents).toBe(row.unitPriceUsdCents * row.quantity);
    }
    expect(cart.subtotalTry).toBe(saved.subtotalTry);
    expect(cart.subtotalUsdCents).toBe(
      rows.reduce((s, r) => s + r.unitPriceUsdCents * r.quantity, 0),
    );
  });

  it("بيدمج البنود المكررة لنفس المتغير", async () => {
    const [a] = c.variantIds;
    const cart = await priceCart([
      { variantId: a, quantity: 1 },
      { variantId: a, quantity: 2 },
    ]);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ variantId: a, quantity: 3 });
    expect(cart.lines[0]!.lineTotalTry).toBe(cart.lines[0]!.unitPriceTry * 3);
  });

  it("كمية أكبر من المتاح ← reduced والسطر متسعّر بالمتاح؛ المتاح 0 ← مش بـ lines", async () => {
    const d = await catalog([{ stock: 4 }, { stock: 0 }]);
    const [x, y] = d.variantIds;
    const cart = await priceCart([
      { variantId: x, quantity: 6 },
      { variantId: y, quantity: 1 },
    ]);

    expect(cart.reduced).toEqual([
      { variantId: x, requested: 6, available: 4 },
      { variantId: y, requested: 1, available: 0 },
    ]);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ variantId: x, quantity: 4 });
    expect(cart.lines[0]!.lineTotalTry).toBe(cart.lines[0]!.unitPriceTry * 4);
    expect(cart.subtotalTry).toBe(cart.lines[0]!.lineTotalTry);
  });

  it("منتج مؤرشف، متغير غير فعّال، أو متغير مش موجود ← unavailable", async () => {
    const archived = await catalog([{ stock: 5 }]);
    const inactive = await catalog([{ stock: 5 }]);
    await db
      .update(products)
      .set({ status: "archived" })
      .where(eq(products.id, archived.productId));
    await db
      .update(productVariants)
      .set({ isActive: false })
      .where(eq(productVariants.id, inactive.variantIds[0]));

    const [a] = c.variantIds;
    const missing = 2_000_000_000;
    const cart = await priceCart([
      { variantId: archived.variantIds[0], quantity: 1 },
      { variantId: inactive.variantIds[0], quantity: 1 },
      { variantId: missing, quantity: 1 },
      { variantId: a, quantity: 1 },
    ]);

    expect(cart.unavailable.sort((p, q) => p - q)).toEqual(
      [archived.variantIds[0], inactive.variantIds[0], missing].sort((p, q) => p - q),
    );
    expect(cart.lines.map((l) => l.variantId)).toEqual([a]);
  });
});

describe("priceCartAction", () => {
  it("مدخل غلط ← INVALID_INPUT مع fieldErrors", async () => {
    const res = await priceCartAction([{ variantId: 1, quantity: 21 }]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("INVALID_INPUT");
      expect(res.fieldErrors).toBeDefined();
    }
  });

  it("سلة فاضية مرفوضة", async () => {
    const res = await priceCartAction([]);
    expect(res).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  });
});
