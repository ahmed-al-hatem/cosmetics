import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { orderStatusHistory, orders, paymentReceipts } from "@/db/schema";
import { RECEIPT_MAX_BYTES } from "@/utils/file-type";
import { setStorage, type Bucket, type ObjectStorage } from "@/lib/storage";
import { createOrder } from "@/features/orders/server/create-order";
import { expireOverdueOrders } from "@/features/orders/server/expire";
import {
  getReceiptUrl,
  ReceiptError,
  reviewReceipt,
  uploadReceipt,
} from "@/features/payments/server/receipts";
import { transitionOrder } from "@/features/orders/server/transition";
import {
  checkoutInput,
  cleanup,
  countMovements,
  createCatalog,
  createTestUser,
  ctx,
  getOrder,
  getStock,
  type Catalog,
} from "@/test/fixtures";

/* ───────────────────────── R2 mock ───────────────────────── */

/** تخزين بالذاكرة بدل R2 — الداتابيز حقيقية (Neon test branch) */
class MemoryStorage implements ObjectStorage {
  objects = new Map<string, { body: Uint8Array; contentType: string }>();
  /** hook بعد put لطلب معيّن — لمحاكاة تغيير متزامن أثناء الرفع (لكل طلب لحاله، لأن الاختبارات concurrent) */
  onPut = new Map<string, () => Promise<void>>();

  async put(bucket: Bucket, key: string, body: Uint8Array, contentType: string) {
    this.objects.set(`${bucket}/${key}`, { body, contentType });
    const orderId = key.split("/")[1];
    await this.onPut.get(orderId)?.();
  }
  async delete(bucket: Bucket, key: string) {
    this.objects.delete(`${bucket}/${key}`);
  }
  async get(bucket: Bucket, key: string) {
    return this.objects.get(`${bucket}/${key}`)?.body ?? null;
  }
  async list(bucket: Bucket, prefix: string) {
    return [...this.objects.keys()]
      .filter((k) => k.startsWith(`${bucket}/${prefix}`))
      .map((k) => k.slice(bucket.length + 1));
  }
  async signedGetUrl(key: string, ttlSeconds: number) {
    return `https://r2.test/${key}?ttl=${ttlSeconds}`;
  }
  keysFor(orderId: string) {
    return [...this.objects.keys()].filter((k) => k.startsWith(`private/receipts/${orderId}/`));
  }
}

const storage = new MemoryStorage();

/* ───────────────────────── Setup ───────────────────────── */

let admin: string;
let customer: string;
let bannedAdmin: string;
/** متغير مختلف لكل طلب بالدور — الاختبارات concurrent وcreateOrder بيقفل المتغير */
let catalog: Catalog;
let variantNext = 0;
/** متغير خاص باختبار الـ expire — الـ cron بيلغي كل طلبات الملف بنفس اللحظة */
let expiryCatalog: Catalog;

beforeAll(async () => {
  setStorage(storage);
  admin = await createTestUser();
  customer = await createTestUser("customer");
  bannedAdmin = await createTestUser("admin", { banned: true });
  catalog = await createCatalog(Array.from({ length: 24 }, () => ({ stock: 200 })));
  expiryCatalog = await createCatalog([{ stock: 10 }]);
});

afterAll(async () => {
  setStorage(null);
  await cleanup([catalog, expiryCatalog], [admin, customer, bannedAdmin]);
});

async function newOrder(
  paymentMethod: "bank_transfer" | "whatsapp" = "bank_transfer",
  variantId = catalog.variantIds[variantNext++ % catalog.variantIds.length],
) {
  const input = await checkoutInput({
    items: [{ variantId, quantity: 1 }],
    paymentMethod,
  });
  const o = await createOrder(input, ctx);
  return { id: o.orderId, token: o.trackingToken };
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** ملف بأسماء وMIME مضللة — السيرفر لازم يعتمد على البايتات بس */
function file(header: number[] = PNG, size = 2048, name = "my receipt.PNG", type = "image/png") {
  const bytes = new Uint8Array(size);
  bytes.set(header);
  return new File([bytes], name, { type });
}

async function expectCode(p: Promise<unknown>, code: string) {
  const err: unknown = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ReceiptError);
  expect((err as ReceiptError).code).toBe(code);
}

async function receiptsOf(orderId: string) {
  return db
    .select()
    .from(paymentReceipts)
    .where(eq(paymentReceipts.orderId, orderId))
    .orderBy(desc(paymentReceipts.id));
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

async function setDue(orderId: string, paymentDueAt: Date | null) {
  await db.update(orders).set({ paymentDueAt }).where(eq(orders.id, orderId));
}

const HOUR = 3_600_000;

/* ───────────────────────── uploadReceipt ───────────────────────── */
// كل اختبار بطلبه الخاص → concurrent. اختبار الـ expire بالآخر بيضل متسلسل
// لأنه بيلغي كل طلبات الـ awaiting_payment بالداتابيز.

describe("uploadReceipt", () => {
  it.concurrent(
    "stores the file privately under a random key and marks the order submitted",
    async () => {
      const o = await newOrder();
      const r = await uploadReceipt(o.token, file());

      const [row] = await receiptsOf(o.id);
      expect(row.id).toBe(r.receiptId);
      expect(row.mimeType).toBe("image/png");
      expect(row.sizeBytes).toBe(2048);
      expect(row.review).toBe("pending");
      expect(row.storageKey).toMatch(new RegExp(`^receipts/${o.id}/[0-9a-f-]{36}\\.png$`));
      expect(row.storageKey).not.toContain("receipt.PNG");

      const stored = storage.objects.get(`private/${row.storageKey}`);
      expect(stored?.contentType).toBe("image/png");

      const order = await getOrder(o.id);
      expect(order.status).toBe("awaiting_payment");
      expect(order.paymentStatus).toBe("submitted");

      const h = await lastHistory(o.id);
      expect(h.source).toBe("customer");
      expect(h.toStatus).toBe("awaiting_payment");
    },
  );

  it.concurrent("detects the type from bytes, not the name or browser MIME", async () => {
    const o = await newOrder();
    const pdf = [..."%PDF-1.4"].map((c) => c.charCodeAt(0));
    await uploadReceipt(o.token, file(pdf, 500, "x.jpg", "image/jpeg"));
    const [row] = await receiptsOf(o.id);
    expect(row.mimeType).toBe("application/pdf");
    expect(row.storageKey.endsWith(".pdf")).toBe(true);
  });

  it.concurrent.for([
    [
      "exe named .jpg",
      () => file([0x4d, 0x5a], 1000, "a.jpg", "image/jpeg"),
      "FILE_TYPE_NOT_ALLOWED",
    ],
    ["empty file", () => new File([], "a.png", { type: "image/png" }), "FILE_EMPTY"],
    ["file over 4MB", () => file(PNG, RECEIPT_MAX_BYTES + 1), "FILE_TOO_LARGE"],
  ] as const)("rejects %s without touching storage or the order", async ([, make, code]) => {
    const o = await newOrder();
    await expectCode(uploadReceipt(o.token, make()), code);
    expect(storage.keysFor(o.id)).toHaveLength(0);
    expect(await receiptsOf(o.id)).toHaveLength(0);
    expect((await getOrder(o.id)).paymentStatus).toBe("pending");
  });

  it.concurrent("rejects an unknown tracking token", async () => {
    await expectCode(uploadReceipt("no-such-token", file()), "ORDER_NOT_FOUND");
  });

  it.concurrent("rejects non-bank-transfer orders", async () => {
    // COD معطّل بالإعدادات الافتراضية — واتساب كمان awaiting_payment فهو الحالة المهمة
    const wa = await newOrder("whatsapp");
    await expectCode(uploadReceipt(wa.token, file()), "NOT_BANK_TRANSFER");
    expect(storage.keysFor(wa.id)).toHaveLength(0);
  });

  it.concurrent("rejects orders that are no longer awaiting payment", async () => {
    const o = await newOrder();
    await transitionOrder(o.id, "new", { actorId: admin });
    await expectCode(uploadReceipt(o.token, file()), "NOT_AWAITING_PAYMENT");
    expect(storage.keysFor(o.id)).toHaveLength(0);
  });

  it.concurrent("blocks a second upload while one is under review", async () => {
    const o = await newOrder();
    await uploadReceipt(o.token, file());
    await expectCode(uploadReceipt(o.token, file()), "RECEIPT_UNDER_REVIEW");
    expect(storage.keysFor(o.id)).toHaveLength(1);
  });

  it.concurrent("allows 5 uploads per order per hour", async () => {
    const o = await newOrder();
    await db.insert(paymentReceipts).values(
      Array.from({ length: 5 }, (_, i) => ({
        orderId: o.id,
        storageKey: `receipts/${o.id}/seed-${i}.png`,
        mimeType: "image/png",
        sizeBytes: 10,
        review: "rejected" as const,
      })),
    );
    await expectCode(uploadReceipt(o.token, file()), "RATE_LIMITED");

    // الرفعات الأقدم من ساعة ما بتنحسب
    await db
      .update(paymentReceipts)
      .set({ uploadedAt: new Date(Date.now() - 2 * HOUR) })
      .where(eq(paymentReceipts.orderId, o.id));
    await uploadReceipt(o.token, file());
    expect((await getOrder(o.id)).paymentStatus).toBe("submitted");
  });

  it.concurrent("deletes the uploaded file if the DB transaction fails", async () => {
    const o = await newOrder();
    // أثناء الرفع لـ R2، الأدمن بيلغي الطلب → الفحص بعد القفل بيفشل
    storage.onPut.set(o.id, async () => {
      await transitionOrder(o.id, "cancelled", { actorId: admin, cancelReason: "اختبار" });
    });
    await expectCode(uploadReceipt(o.token, file()), "NOT_AWAITING_PAYMENT");
    expect(storage.keysFor(o.id)).toHaveLength(0);
    expect(await receiptsOf(o.id)).toHaveLength(0);
  });
});

/* ───────────────────────── getReceiptUrl ───────────────────────── */

describe("getReceiptUrl", () => {
  it.concurrent("returns a 5-minute signed URL for admins only", async () => {
    const o = await newOrder();
    const { receiptId } = await uploadReceipt(o.token, file());
    const [row] = await receiptsOf(o.id);

    await expectCode(getReceiptUrl(receiptId, customer), "FORBIDDEN");
    await expectCode(getReceiptUrl(receiptId, "no-such-user"), "FORBIDDEN");
    await expectCode(getReceiptUrl(receiptId, bannedAdmin), "FORBIDDEN");
    expect(await getReceiptUrl(receiptId, admin)).toBe(`https://r2.test/${row.storageKey}?ttl=300`);
  });

  it.concurrent("rejects an unknown receipt", async () => {
    await expectCode(getReceiptUrl(2_000_000_000, admin), "RECEIPT_NOT_FOUND");
  });
});

/* ───────────────────────── reviewReceipt ───────────────────────── */

describe("reviewReceipt", () => {
  it.concurrent("approve → receipt approved, order new, payment verified", async () => {
    const o = await newOrder();
    const { receiptId } = await uploadReceipt(o.token, file());

    await expectCode(reviewReceipt(receiptId, "approve", customer), "FORBIDDEN");
    await expectCode(reviewReceipt(receiptId, "approve", bannedAdmin), "FORBIDDEN");
    await reviewReceipt(receiptId, "approve", admin);

    const [row] = await receiptsOf(o.id);
    expect(row.review).toBe("approved");
    expect(row.reviewedBy).toBe(admin);
    expect(row.reviewedAt).toBeInstanceOf(Date);

    const order = await getOrder(o.id);
    expect(order.status).toBe("new");
    expect(order.paymentStatus).toBe("verified");
    expect(order.paymentDueAt).toBeNull();

    const h = await lastHistory(o.id);
    expect(h.fromStatus).toBe("awaiting_payment");
    expect(h.toStatus).toBe("new");
    expect(h.changedBy).toBe(admin);

    await expectCode(reviewReceipt(receiptId, "approve", admin), "ALREADY_REVIEWED");
    await expectCode(reviewReceipt(receiptId, "reject", admin, "x"), "ALREADY_REVIEWED");
  });

  it.concurrent(
    "approve fails if the order was cancelled meanwhile, and leaves the receipt pending",
    async () => {
      const o = await newOrder();
      const { receiptId } = await uploadReceipt(o.token, file());
      await transitionOrder(o.id, "cancelled", { actorId: admin, cancelReason: "اختبار" });

      const err = await reviewReceipt(receiptId, "approve", admin).catch((e: unknown) => e);
      expect((err as { code: string }).code).toBe("INVALID_TRANSITION");
      expect((await receiptsOf(o.id))[0].review).toBe("pending");
    },
  );

  it.concurrent("reject requires a reason", async () => {
    const o = await newOrder();
    const { receiptId } = await uploadReceipt(o.token, file());
    await expectCode(reviewReceipt(receiptId, "reject", admin), "REASON_REQUIRED");
    await expectCode(reviewReceipt(receiptId, "reject", admin, "   "), "REASON_REQUIRED");
    expect((await receiptsOf(o.id))[0].review).toBe("pending");
  });

  it.concurrent(
    "reject → order stays awaiting_payment and the customer can upload again",
    async () => {
      const o = await newOrder();
      const { receiptId } = await uploadReceipt(o.token, file());
      const dueBefore = (await getOrder(o.id)).paymentDueAt;

      await expectCode(reviewReceipt(receiptId, "reject", customer, "مبلغ ناقص"), "FORBIDDEN");
      await reviewReceipt(receiptId, "reject", admin, "  مبلغ ناقص ");

      const [row] = await receiptsOf(o.id);
      expect(row.review).toBe("rejected");
      expect(row.rejectionReason).toBe("مبلغ ناقص");
      expect(row.reviewedBy).toBe(admin);

      const order = await getOrder(o.id);
      expect(order.status).toBe("awaiting_payment");
      expect(order.paymentStatus).toBe("rejected");
      // المهلة الأصلية (48 ساعة) أطول من 24 → ما بتتغير
      expect(order.paymentDueAt).toEqual(dueBefore);

      const h = await lastHistory(o.id);
      expect(h.changedBy).toBe(admin);
      expect(h.note).toContain("مبلغ ناقص");

      await uploadReceipt(o.token, file());
      expect((await getOrder(o.id)).paymentStatus).toBe("submitted");
      expect(await receiptsOf(o.id)).toHaveLength(2);
    },
  );

  it.concurrent("reject with 1h left → due becomes ≈ now + 24h", async () => {
    const o = await newOrder();
    const { receiptId } = await uploadReceipt(o.token, file());
    await setDue(o.id, new Date(Date.now() + HOUR));

    const before = Date.now();
    await reviewReceipt(receiptId, "reject", admin, "صورة غير واضحة");
    const due = (await getOrder(o.id)).paymentDueAt!.getTime();
    expect(due).toBeGreaterThanOrEqual(before + 24 * HOUR - 1000);
    expect(due).toBeLessThanOrEqual(Date.now() + 24 * HOUR + 1000);
  });

  it.concurrent("reject with no auto-cancel (null) keeps paymentDueAt null", async () => {
    const o = await newOrder();
    const { receiptId } = await uploadReceipt(o.token, file());
    await setDue(o.id, null);
    await reviewReceipt(receiptId, "reject", admin, "صورة غير واضحة");
    expect((await getOrder(o.id)).paymentDueAt).toBeNull();
  });
});

/* ───────────────────────── expire after reject ───────────────────────── */

describe("expireOverdueOrders with receipts", () => {
  it("does not cancel right after an overdue rejection, but cancels once the new window ends", async () => {
    const variantId = expiryCatalog.variantIds[0];
    const o = await newOrder("bank_transfer", variantId);
    const { receiptId } = await uploadReceipt(o.token, file());

    // المهلة خلصت وهو submitted → الـ cron ما بيلمسه
    await setDue(o.id, new Date(Date.now() - HOUR));
    await expireOverdueOrders(new Date());
    expect((await getOrder(o.id)).status).toBe("awaiting_payment");

    await reviewReceipt(receiptId, "reject", admin, "مبلغ ناقص");
    const due = (await getOrder(o.id)).paymentDueAt!;
    expect(due.getTime()).toBeGreaterThan(Date.now() + 23 * HOUR);

    await expireOverdueOrders(new Date());
    expect((await getOrder(o.id)).status).toBe("awaiting_payment");

    expect((await getStock(variantId)).reserved).toBe(1);
    await expireOverdueOrders(new Date(Date.now() + 25 * HOUR));
    const order = await getOrder(o.id);
    expect(order.status).toBe("cancelled");
    expect(await countMovements(o.id, "order_released")).toBe(1);
    expect((await getStock(variantId)).reserved).toBe(0);
  });
});
