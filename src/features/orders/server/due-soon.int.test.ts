import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { checkoutInput, cleanup, createCatalog, ctx, type Catalog } from "@/test/fixtures";

/**
 * تنبيه «حجز بيخلص قريباً» من الـ cron: الطلبات حقيقية على branch الـ test، وتيليجرام مراقَب.
 */
const sendTelegram = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/telegram", () => ({ sendTelegram }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T>(fn: T) => fn,
}));

const { createOrder } = await import("./create-order");
const { notifyDueSoonOrders } = await import("./due-soon");

let catalog: Catalog;
beforeAll(async () => {
  catalog = await createCatalog([{ stock: 20 }]);
});
afterAll(() => cleanup([catalog]));

async function orderDueAt(dueAt: Date, paymentStatus?: "submitted") {
  const order = await createOrder(
    await checkoutInput({ items: [{ variantId: catalog.variantIds[0]!, quantity: 1 }] }),
    ctx,
  );
  await db
    .update(orders)
    .set({ paymentDueAt: dueAt, ...(paymentStatus && { paymentStatus }) })
    .where(eq(orders.id, order.orderId));
  return order.orderNumber;
}

describe("notifyDueSoonOrders", () => {
  it("بينبّه بس للحجوزات اللي مهلتها بنافذة هالتشغيل (6 ساعات، 15 دقيقة)", async () => {
    const now = new Date();
    const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    const inWindow = await orderDueAt(at(6 * 60 - 5));
    const tooEarly = await orderDueAt(at(6 * 60 + 5)); // التشغيل الجاي
    const tooLate = await orderDueAt(at(6 * 60 - 20)); // التشغيل اللي قبل
    const submitted = await orderDueAt(at(6 * 60 - 5), "submitted"); // إشعار بانتظار المراجعة

    sendTelegram.mockClear();
    await notifyDueSoonOrders(now);

    const texts = sendTelegram.mock.calls.map((c) => String((c as unknown[])[1]));
    expect(texts.some((t) => t.includes(`#${inWindow}`))).toBe(true);
    for (const n of [tooEarly, tooLate, submitted]) {
      expect(texts.some((t) => t.includes(`#${n}`))).toBe(false);
    }
  });
});
