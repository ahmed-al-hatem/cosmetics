import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";
import { createOrder } from "@/features/orders/server/create-order";
import {
  consumeTrackAttempt,
  loadLastOrderSummary,
  trackOrder,
  TrackError,
} from "@/features/orders/server/track";
import { TRACK_LIMIT } from "@/features/orders/track";
import { checkoutInput, cleanup, createCatalog, ctx, type Catalog } from "@/test/fixtures";

const catalogs: Catalog[] = [];
/** IP وهمي فريد لكل اختبار حتى ما يتشاركوا العدّاد */
const ips: string[] = [];
const newIp = () => {
  const ip = `test-${randomUUID()}`;
  ips.push(ip);
  return ip;
};

let order: { orderNumber: number; trackingToken: string; phone: string; totalTry: number };

beforeAll(async () => {
  const c = await createCatalog([{ stock: 5 }]);
  catalogs.push(c);
  const input = await checkoutInput({ items: [{ variantId: c.variantIds[0]!, quantity: 1 }] });
  const created = await createOrder(input, ctx);
  order = {
    orderNumber: created.orderNumber,
    trackingToken: created.trackingToken,
    phone: input.customer.phone,
    totalTry: created.totalTry,
  };
});

afterAll(async () => {
  await db.delete(rateLimits).where(
    inArray(
      rateLimits.key,
      ips.map((ip) => `track:${ip}`),
    ),
  );
  await cleanup(catalogs);
});

describe("trackOrder", () => {
  it("الرقم + الهاتف الصحيحين ← توكن صفحة الطلب", async () => {
    const result = await trackOrder(
      { orderNumber: order.orderNumber, phone: order.phone },
      newIp(),
    );
    expect(result).toEqual({ trackingToken: order.trackingToken });
  });

  it("رقم غلط أو هاتف غلط ← نفس الخطأ TRACK_NOT_FOUND بدون details", async () => {
    const ip = newIp();
    const otherPhone = order.phone.endsWith("0")
      ? `${order.phone.slice(0, -1)}1`
      : `${order.phone.slice(0, -1)}0`;
    const wrongPhone = await trackOrder(
      { orderNumber: order.orderNumber, phone: otherPhone },
      ip,
    ).catch((e) => e);
    const wrongNumber = await trackOrder(
      { orderNumber: order.orderNumber + 1_000_000, phone: order.phone },
      ip,
    ).catch((e) => e);

    for (const err of [wrongPhone, wrongNumber]) {
      expect(err).toBeInstanceOf(TrackError);
      expect(err.code).toBe("TRACK_NOT_FOUND");
      expect(err.details).toBeUndefined();
    }
  });

  it(`بعد ${TRACK_LIMIT.max} محاولات من نفس الـ IP ← RATE_LIMITED حتى للبيانات الصحيحة، و IP تاني ما بيتأثر`, async () => {
    const ip = newIp();
    const wrong = { orderNumber: order.orderNumber + 1_000_000, phone: order.phone };
    for (let i = 0; i < TRACK_LIMIT.max; i++) {
      const err = await trackOrder(wrong, ip).catch((e) => e);
      expect(err.code).toBe("TRACK_NOT_FOUND");
    }

    const blocked = await trackOrder(
      { orderNumber: order.orderNumber, phone: order.phone },
      ip,
    ).catch((e) => e);
    expect(blocked).toBeInstanceOf(TrackError);
    expect(blocked.code).toBe("RATE_LIMITED");

    await expect(
      trackOrder({ orderNumber: order.orderNumber, phone: order.phone }, newIp()),
    ).resolves.toEqual({ trackingToken: order.trackingToken });
  });

  it("النافذة بتنتهي ← العدّاد بيرجع من 1", async () => {
    const ip = newIp();
    const start = Date.now();
    for (let i = 0; i < TRACK_LIMIT.max; i++) {
      expect(await consumeTrackAttempt(ip, start)).toBe(true);
    }
    expect(await consumeTrackAttempt(ip, start + 1000)).toBe(false);
    expect(await consumeTrackAttempt(ip, start + TRACK_LIMIT.windowMs + 1)).toBe(true);
  });

  it("المحاولات المتزامنة كلها بتنحسب (upsert ذرّي)", async () => {
    const ip = newIp();
    const results = await Promise.all(
      Array.from({ length: TRACK_LIMIT.max + 3 }, () => consumeTrackAttempt(ip)),
    );
    expect(results.filter(Boolean)).toHaveLength(TRACK_LIMIT.max);
  });
});

describe("loadLastOrderSummary", () => {
  it("التوكن ← الرقم والإجمالي والحالة بس", async () => {
    expect(await loadLastOrderSummary(order.trackingToken)).toEqual({
      orderNumber: order.orderNumber,
      totalTry: order.totalTry,
      status: "awaiting_payment",
    });
  });

  it("توكن مش لطلب أو تالف ← null", async () => {
    expect(await loadLastOrderSummary("A".repeat(32))).toBeNull();
    expect(await loadLastOrderSummary("../x")).toBeNull();
  });
});
