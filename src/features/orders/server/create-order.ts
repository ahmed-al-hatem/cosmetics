import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  customerAddresses,
  districts,
  orderItems,
  orderStatusHistory,
  orders,
  productImages,
  provinces,
  type AddressSnapshot,
} from "@/db/schema";
import type { CheckoutInput } from "@/features/checkout/schemas";
import { MAX_ADDRESSES } from "@/features/account/errors";
import { INITIAL_STATUS } from "@/features/orders/status";
import {
  getCurrentRate,
  getSettings,
  NoExchangeRateError,
} from "@/features/settings/server/settings";
import { applyStockMovement } from "@/features/inventory/server/movements";
import { lowStockCrossings, type LowStockAlert } from "@/features/inventory/low-stock";
import { desiLines, loadPricedLines, mergeItems, OrderError, quoteShipping } from "./pricing";

/* ───────────────────────── Types ───────────────────────── */

export { OrderError };

export type CreateOrderContext = { userId: string | null; clientIp: string | null };

export type OrderSummary = {
  orderId: string;
  orderNumber: number;
  trackingToken: string;
  status: (typeof orders.$inferSelect)["status"];
  paymentMethod: (typeof orders.$inferSelect)["paymentMethod"];
  paymentDueAt: Date | null;
  totalTry: number;
  customerName: string;
  customerPhone: string;
  provinceName: string;
  items: { name: string; label: string | null; quantity: number; lineTotalTry: number }[];
  /** true = نفس idempotencyKey وصل مرة تانية، ورجّعنا الطلب الأصلي */
  duplicate: boolean;
  /** أحجام نزل متاحها لعند حد المخزون القليل بهالطلب (تنبيه تيليجرام) — فاضي للمكرّر */
  lowStock: LowStockAlert[];
};

const RATE_LIMIT = { perPhonePerHour: 5, perIpPerHour: 10 };

/* ───────────────────────── Main ───────────────────────── */

/**
 * إنشاء طلب — كل الخطوات الحرجة بـ transaction وحدة:
 * تنجح كلها أو تفشل كلها، فما في طلب بدون حجز ولا حجز بدون طلب.
 */
export async function createOrder(
  input: CheckoutInput,
  ctx: CreateOrderContext,
): Promise<OrderSummary> {
  // 1) نفس الطلب وصل قبل؟ (ضغط مرتين / إعادة إرسال بعد انقطاع)
  const existing = await findByIdempotencyKey(input.idempotencyKey);
  if (existing) return existing;

  // 2) الإعدادات وطريقة الدفع
  const settings = await getSettings();
  if (!settings.payment_methods[input.paymentMethod]) {
    throw new OrderError("PAYMENT_METHOD_DISABLED");
  }

  // 3) حماية من الطلبات الوهمية
  await assertRateLimit(input.customer.phone, ctx.clientIp);

  // 4) العنوان (قبل الـ transaction — قراءة فقط)
  const address = await resolveAddress(input, ctx.userId);

  // 5) دمج البنود المكررة لنفس المتغير
  const merged = mergeItems(input.items);

  try {
    const summary = await db.transaction(async (tx) => {
      // 6) سعر الصرف الساري — يتجمّد بالطلب
      const rate = await getCurrentRate(tx);

      // 7) قفل المتغيرات وقراءتها، التحقق من التوفر، والأسعار (التقريب لكل قطعة ثم الضرب بالكمية)
      const { lines, unavailable, outOfStock } = await loadPricedLines(tx, merged, {
        rate,
        lock: true,
      });
      if (unavailable.length) throw new OrderError("PRODUCT_UNAVAILABLE", { unavailable });
      if (outOfStock.length) throw new OrderError("OUT_OF_STOCK", { outOfStock });

      // 8) الصورة الرئيسية لكل منتج (للنسخة داخل الطلب)
      const productIds = [...new Set(lines.map((l) => l.r.productId))];
      const images = await tx
        .select({ productId: productImages.productId, key: productImages.storageKey })
        .from(productImages)
        .where(inArray(productImages.productId, productIds))
        .orderBy(asc(productImages.sortOrder));
      const mainImage = new Map<number, string>();
      for (const img of images)
        if (!mainImage.has(img.productId)) mainImage.set(img.productId, img.key);

      const subtotalTry = lines.reduce((s, l) => s + l.lineTotalTry, 0);
      const subtotalUsdCents = lines.reduce((s, l) => s + l.lineUsdCents, 0);

      // 9) الشحن — نفس حساب تقدير الـ checkout (priceCart مع الولاية)
      const { totalDesi, shippingUsdCents, shippingTry } = await quoteShipping(tx, {
        lines: desiLines(lines),
        subtotalUsdCents,
        zoneId: address.zoneId,
        shipping: settings.shipping,
        rate,
      });
      const totalTry = subtotalTry + shippingTry;

      // 9b) الإجمالي اللي شافه الزبون — قيمة مقارنة بس، المبالغ كلها من السيرفر. مختلف ←
      // ولا شي بينكتب (rollback)، والواجهة بتعرض الجديد وبتعيد الإرسال بموافقة الزبون.
      if (input.expectedTotalTry !== undefined && input.expectedTotalTry !== totalTry) {
        throw new OrderError("PRICE_CHANGED", {
          expectedTotalTry: input.expectedTotalTry,
          totalTry,
        });
      }

      // 10) الحالة والمهلة
      const method = input.paymentMethod;
      const status = INITIAL_STATUS[method];
      const windowHours = method === "cod" ? null : settings.reservation_windows[method];
      const now = new Date();
      const paymentDueAt = windowHours ? new Date(now.getTime() + windowHours * 3_600_000) : null;

      // 11) إنشاء الطلب
      const [order] = await tx
        .insert(orders)
        .values({
          idempotencyKey: input.idempotencyKey,
          trackingToken: randomBytes(24).toString("base64url"),
          userId: ctx.userId,
          status,
          paymentMethod: method,
          paymentStatus: method === "cod" ? "collect_on_delivery" : "pending",
          paymentDueAt,
          customerName: input.customer.fullName,
          customerPhone: input.customer.phone,
          customerEmail: input.customer.email ?? null,
          shippingAddress: address.snapshot,
          shippingProvinceId: address.snapshot.provinceId,
          customerNote: input.note ?? null,
          exchangeRate: rate,
          subtotalTry,
          shippingTry,
          discountTry: 0,
          totalTry,
          totalUsdCents: subtotalUsdCents + shippingUsdCents,
          totalDesi: totalDesi.toFixed(2),
          termsAcceptedAt: now,
          kvkkAcceptedAt: now,
          clientIp: ctx.clientIp,
        })
        .returning({
          id: orders.id,
          orderNumber: orders.orderNumber,
          trackingToken: orders.trackingToken,
        });

      // 12) البنود (نسخة مجمّدة)
      await tx.insert(orderItems).values(
        lines.map((l) => ({
          orderId: order.id,
          variantId: l.r.variantId,
          productId: l.r.productId,
          productName: l.r.name,
          variantLabel: l.r.optionLabel?.ar ?? null,
          sku: l.r.sku,
          imageKey: mainImage.get(l.r.productId) ?? null,
          quantity: l.quantity,
          unitPriceUsdCents: l.r.priceUsdCents,
          unitPriceTry: l.unitPriceTry,
          lineTotalTry: l.lineTotalTry,
        })),
      );

      // 13) حجز المخزون + سجل الحركات
      for (const l of lines) {
        await applyStockMovement(tx, {
          variantId: l.r.variantId,
          type: "order_reserved",
          reservedDelta: l.quantity,
          orderId: order.id,
          note: `طلب #${order.orderNumber}`,
        });
      }

      // 14) أول سطر بسجل الحالات
      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        fromStatus: null,
        toStatus: status,
        changedBy: null,
        source: "customer",
      });

      // 15) حفظ العنوان بالحساب (اختياري). عند الحد (MAX_ADDRESSES) ما بينحفظ — الطلب أهم
      const [{ n }] =
        input.address.kind === "new" && input.address.saveToAccount && ctx.userId
          ? await tx
              .select({ n: count() })
              .from(customerAddresses)
              .where(eq(customerAddresses.userId, ctx.userId))
          : [{ n: MAX_ADDRESSES }];
      if (input.address.kind === "new" && ctx.userId && n < MAX_ADDRESSES) {
        const f = input.address.fields;
        await tx.insert(customerAddresses).values({
          userId: ctx.userId,
          fullName: input.customer.fullName,
          phone: input.customer.phone,
          provinceId: f.provinceId,
          districtId: f.districtId,
          neighborhood: f.neighborhood,
          street: f.street,
          buildingNo: f.buildingNo,
          apartmentNo: f.apartmentNo ?? null,
          postalCode: f.postalCode ?? null,
          directions: f.directions ?? null,
          isDefault: n === 0, // أول عنوان = الافتراضي
        });
      }

      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        trackingToken: order.trackingToken,
        status,
        paymentMethod: method,
        paymentDueAt,
        totalTry,
        customerName: input.customer.fullName,
        customerPhone: input.customer.phone,
        provinceName: address.snapshot.provinceName,
        items: lines.map((l) => ({
          name: l.r.name,
          label: l.r.optionLabel?.ar ?? null,
          quantity: l.quantity,
          lineTotalTry: l.lineTotalTry,
        })),
        duplicate: false,
        // القيم من الصفوف المقفولة قبل الحجز ← نفس الطلب ما بيقدر يتحسب مرتين
        lowStock: lowStockCrossings(
          lines.map((l) => ({
            variantId: l.r.variantId,
            name: l.r.name,
            label: l.r.optionLabel?.ar ?? null,
            sku: l.r.sku,
            stockOnHand: l.r.stockOnHand,
            stockReserved: l.r.stockReserved,
            lowStockThreshold: l.r.lowStockThreshold,
            quantity: l.quantity,
          })),
          settings.inventory.defaultLowStockThreshold,
        ),
      } satisfies OrderSummary;
    });

    return summary;
  } catch (err) {
    if (err instanceof NoExchangeRateError) throw new OrderError("NO_EXCHANGE_RATE");
    // سباق نادر: طلبين بنفس المفتاح بنفس اللحظة — التاني بيصطدم بالـ UNIQUE
    if (isUniqueViolation(err, "idempotency_key")) {
      const again = await findByIdempotencyKey(input.idempotencyKey);
      if (again) return again;
    }
    throw err;
  }
}

/* ───────────────────────── Helpers ───────────────────────── */

async function resolveAddress(input: CheckoutInput, userId: string | null) {
  if (input.address.kind === "saved") {
    if (!userId) throw new OrderError("LOGIN_REQUIRED");
    const [row] = await db
      .select({
        a: customerAddresses,
        provinceName: provinces.name,
        zoneId: provinces.shippingZoneId,
        districtName: districts.name,
      })
      .from(customerAddresses)
      .innerJoin(provinces, eq(provinces.id, customerAddresses.provinceId))
      .innerJoin(districts, eq(districts.id, customerAddresses.districtId))
      .where(
        and(
          eq(customerAddresses.id, input.address.addressId),
          eq(customerAddresses.userId, userId),
        ),
      );
    if (!row) throw new OrderError("ADDRESS_INVALID");
    const a = row.a;
    const snapshot: AddressSnapshot = {
      fullName: a.fullName,
      phone: a.phone,
      provinceId: a.provinceId,
      provinceName: row.provinceName,
      districtId: a.districtId,
      districtName: row.districtName,
      neighborhood: a.neighborhood,
      street: a.street,
      buildingNo: a.buildingNo,
      apartmentNo: a.apartmentNo ?? undefined,
      postalCode: a.postalCode ?? undefined,
      directions: a.directions ?? undefined,
    };
    return { snapshot, zoneId: row.zoneId };
  }

  const f = input.address.fields;
  const [row] = await db
    .select({
      provinceName: provinces.name,
      zoneId: provinces.shippingZoneId,
      districtName: districts.name,
    })
    .from(districts)
    .innerJoin(provinces, eq(provinces.id, districts.provinceId))
    .where(and(eq(districts.id, f.districtId), eq(districts.provinceId, f.provinceId)));
  // المنطقة لازم تكون تابعة للولاية المختارة
  if (!row) throw new OrderError("ADDRESS_INVALID");

  const snapshot: AddressSnapshot = {
    fullName: input.customer.fullName,
    phone: input.customer.phone,
    provinceId: f.provinceId,
    provinceName: row.provinceName,
    districtId: f.districtId,
    districtName: row.districtName,
    neighborhood: f.neighborhood,
    street: f.street,
    buildingNo: f.buildingNo,
    apartmentNo: f.apartmentNo,
    postalCode: f.postalCode,
    directions: f.directions,
  };
  return { snapshot, zoneId: row.zoneId };
}

/** حد بسيط من الداتابيز نفسها — بدون Redis */
async function assertRateLimit(phone: string, ip: string | null) {
  const since = new Date(Date.now() - 3_600_000);
  const [byPhone] = await db
    .select({ n: count() })
    .from(orders)
    .where(and(eq(orders.customerPhone, phone), gte(orders.createdAt, since)));
  if (byPhone.n >= RATE_LIMIT.perPhonePerHour) throw new OrderError("RATE_LIMITED");

  if (ip) {
    const [byIp] = await db
      .select({ n: count() })
      .from(orders)
      .where(and(eq(orders.clientIp, ip), gte(orders.createdAt, since)));
    if (byIp.n >= RATE_LIMIT.perIpPerHour) throw new OrderError("RATE_LIMITED");
  }
}

async function findByIdempotencyKey(key: string): Promise<OrderSummary | null> {
  const [o] = await db.select().from(orders).where(eq(orders.idempotencyKey, key));
  if (!o) return null;
  const items = await db
    .select({
      name: orderItems.productName,
      label: orderItems.variantLabel,
      quantity: orderItems.quantity,
      lineTotalTry: orderItems.lineTotalTry,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, o.id));
  return {
    orderId: o.id,
    orderNumber: o.orderNumber,
    trackingToken: o.trackingToken,
    status: o.status,
    paymentMethod: o.paymentMethod,
    paymentDueAt: o.paymentDueAt,
    totalTry: o.totalTry,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    provinceName: o.shippingAddress.provinceName,
    items,
    duplicate: true,
    lowStock: [],
  };
}

function isUniqueViolation(err: unknown, column: string): boolean {
  // Drizzle بيغلّف خطأ Postgres بـ cause
  const e = (err as { cause?: unknown })?.cause ?? err;
  const pg = e as { code?: string; constraint?: string; detail?: string };
  return (
    pg?.code === "23505" &&
    (pg.constraint?.includes(column) === true || pg.detail?.includes(column) === true)
  );
}
