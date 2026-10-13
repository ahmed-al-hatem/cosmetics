import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  INITIAL_STATUS,
  customerAddresses,
  districts,
  orderItems,
  orderStatusHistory,
  orders,
  productImages,
  productTranslations,
  productVariants,
  products,
  provinces,
  shippingRates,
  usdCentsToTry,
  type AddressSnapshot,
} from "@/db/schema";
import type { CheckoutInput } from "@/features/checkout/schemas";
import { getCurrentRate, getSettings, NoExchangeRateError } from "@/features/settings/server/settings";
import { calcShippingUsdCents, calcTotalDesi, ShippingError } from "@/features/checkout/shipping";
import { applyStockMovement } from "@/features/inventory/server/movements";

/* ───────────────────────── Types ───────────────────────── */

export type OrderErrorCode =
  | "PAYMENT_METHOD_DISABLED"
  | "RATE_LIMITED"
  | "LOGIN_REQUIRED"
  | "ADDRESS_INVALID"
  | "PRODUCT_UNAVAILABLE"
  | "OUT_OF_STOCK"
  | "SHIPPING_UNAVAILABLE"
  | "NO_EXCHANGE_RATE";

export class OrderError extends Error {
  constructor(
    public code: OrderErrorCode,
    public details?: unknown,
  ) {
    super(code);
  }
}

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
  const merged = new Map<number, number>();
  for (const item of input.items) {
    merged.set(item.variantId, (merged.get(item.variantId) ?? 0) + item.quantity);
  }
  const variantIds = [...merged.keys()].sort((a, b) => a - b);

  try {
    const summary = await db.transaction(async (tx) => {
      // 6) سعر الصرف الساري — يتجمّد بالطلب
      const rate = await getCurrentRate(tx);

      // 7) قفل المتغيرات وقراءتها (بترتيب ثابت ضد الـ deadlock)
      const rows = await tx
        .select({
          variantId: productVariants.id,
          productId: products.id,
          sku: productVariants.sku,
          optionLabel: productVariants.optionLabel,
          priceUsdCents: productVariants.priceUsdCents,
          stockOnHand: productVariants.stockOnHand,
          stockReserved: productVariants.stockReserved,
          variantActive: productVariants.isActive,
          productStatus: products.status,
          desi: products.desi,
          name: productTranslations.name,
        })
        .from(productVariants)
        .innerJoin(products, eq(products.id, productVariants.productId))
        .innerJoin(
          productTranslations,
          and(
            eq(productTranslations.productId, products.id),
            eq(productTranslations.locale, "ar"),
          ),
        )
        .where(inArray(productVariants.id, variantIds))
        .orderBy(asc(productVariants.id))
        .for("update", { of: productVariants });

      // 8) التحقق: موجود؟ فعّال؟ متوفر؟ — نجمع كل المشاكل مرة وحدة للواجهة
      const byId = new Map(rows.map((r) => [r.variantId, r]));
      const unavailable: number[] = [];
      const outOfStock: { variantId: number; requested: number; available: number }[] = [];

      for (const [variantId, requested] of merged) {
        const r = byId.get(variantId);
        if (!r || !r.variantActive || r.productStatus !== "active") {
          unavailable.push(variantId);
          continue;
        }
        const available = r.stockOnHand - r.stockReserved;
        if (available < requested) outOfStock.push({ variantId, requested, available });
      }
      if (unavailable.length) throw new OrderError("PRODUCT_UNAVAILABLE", { unavailable });
      if (outOfStock.length) throw new OrderError("OUT_OF_STOCK", { outOfStock });

      // 9) الصورة الرئيسية لكل منتج (للنسخة داخل الطلب)
      const productIds = [...new Set(rows.map((r) => r.productId))];
      const images = await tx
        .select({ productId: productImages.productId, key: productImages.storageKey })
        .from(productImages)
        .where(inArray(productImages.productId, productIds))
        .orderBy(asc(productImages.sortOrder));
      const mainImage = new Map<number, string>();
      for (const img of images) if (!mainImage.has(img.productId)) mainImage.set(img.productId, img.key);

      // 10) الأسعار: التقريب لكل قطعة ثم الضرب بالكمية
      const lines = variantIds.map((variantId) => {
        const r = byId.get(variantId)!;
        const quantity = merged.get(variantId)!;
        const unitPriceTry = usdCentsToTry(r.priceUsdCents, rate);
        return {
          r,
          quantity,
          unitPriceTry,
          lineTotalTry: unitPriceTry * quantity,
          lineUsdCents: r.priceUsdCents * quantity,
        };
      });

      const subtotalTry = lines.reduce((s, l) => s + l.lineTotalTry, 0);
      const subtotalUsdCents = lines.reduce((s, l) => s + l.lineUsdCents, 0);

      // 11) الشحن
      const totalDesi = calcTotalDesi(
        lines.map((l) => ({ desi: l.r.desi == null ? null : Number(l.r.desi), quantity: l.quantity })),
        settings.shipping.defaultDesi,
      );

      if (address.zoneId == null && settings.shipping.mode === "table") {
        throw new OrderError("SHIPPING_UNAVAILABLE", { reason: "NO_ZONE" });
      }
      const zoneRates =
        address.zoneId == null
          ? []
          : (
              await tx
                .select()
                .from(shippingRates)
                .where(eq(shippingRates.zoneId, address.zoneId))
            ).map((z) => ({
              desiMin: Number(z.desiMin),
              desiMax: z.desiMax == null ? null : Number(z.desiMax),
              priceUsdCents: z.priceUsdCents,
            }));

      let shippingUsdCents: number;
      try {
        shippingUsdCents = calcShippingUsdCents({
          totalDesi,
          subtotalUsdCents,
          config: settings.shipping,
          zoneRates,
        });
      } catch (e) {
        if (e instanceof ShippingError) throw new OrderError("SHIPPING_UNAVAILABLE", { reason: e.code });
        throw e;
      }
      const shippingTry = shippingUsdCents === 0 ? 0 : usdCentsToTry(shippingUsdCents, rate);
      const totalTry = subtotalTry + shippingTry;

      // 12) الحالة والمهلة
      const method = input.paymentMethod;
      const status = INITIAL_STATUS[method];
      const windowHours = method === "cod" ? null : settings.reservation_windows[method];
      const now = new Date();
      const paymentDueAt = windowHours ? new Date(now.getTime() + windowHours * 3_600_000) : null;

      // 13) إنشاء الطلب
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

      // 14) البنود (نسخة مجمّدة)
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

      // 15) حجز المخزون + سجل الحركات
      for (const l of lines) {
        await applyStockMovement(tx, {
          variantId: l.r.variantId,
          type: "order_reserved",
          reservedDelta: l.quantity,
          orderId: order.id,
          note: `طلب #${order.orderNumber}`,
        });
      }

      // 16) أول سطر بسجل الحالات
      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        fromStatus: null,
        toStatus: status,
        changedBy: null,
        source: "customer",
      });

      // 17) حفظ العنوان بالحساب (اختياري)
      if (input.address.kind === "new" && input.address.saveToAccount && ctx.userId) {
        const [{ n }] = await tx
          .select({ n: count() })
          .from(customerAddresses)
          .where(eq(customerAddresses.userId, ctx.userId));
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
        and(eq(customerAddresses.id, input.address.addressId), eq(customerAddresses.userId, userId)),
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
