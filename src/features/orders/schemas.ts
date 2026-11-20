import "@/i18n/zod";
import { z } from "zod";
import { phoneSchema } from "@/features/checkout/schemas";
import { isTrackingToken, parseOrderNumber } from "./track";

/** `/track`: رقم الطلب (`#10482` / `SK-10482` / `10482`) + الهاتف اللي انطلب فيه (← E.164) */
export const trackOrderSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const n = parseOrderNumber(value);
      if (n === null) {
        ctx.addIssue({ code: "custom", message: "invalid_order_number" });
        return z.NEVER;
      }
      return n;
    }),
  phone: phoneSchema,
});
export type TrackOrderFormInput = z.input<typeof trackOrderSchema>;
export type TrackOrderInput = z.output<typeof trackOrderSchema>;

/** بطاقة «آخر طلب من هذا الجهاز»: التوكن من localStorage */
export const trackingTokenSchema = z.string().refine(isTrackingToken);

/* ───────────────────────── اللوحة ───────────────────────── */

const orderId = z.uuid();
const reason = z.string().trim().min(1).max(500);

/** تجهيز الطلب ← شحنه: الشركة ورقم التتبع إلزاميين (والـ CHECK بالـ DB كمان) */
export const shipOrderSchema = z.object({
  orderId,
  to: z.literal("shipped"),
  carrierName: z.string().trim().min(1).max(80),
  trackingNumber: z.string().trim().min(1).max(80),
});
export type ShipOrderFormInput = z.input<typeof shipOrderSchema>;

export const cancelOrderSchema = z.object({ orderId, to: z.literal("cancelled"), reason });
export type CancelOrderFormInput = z.input<typeof cancelOrderSchema>;

/**
 * تغيير حالة طلب من اللوحة. `new` لطلب واتساب بده `paymentStatus` (السيرفر بيرفض بدونه)؛
 * لحوالة بيصير verified تلقائياً. `returned`: `restock` = false للمفتوح اللي ما بيرجع للرف.
 */
export const adminTransitionSchema = z.discriminatedUnion("to", [
  z.object({
    orderId,
    to: z.literal("new"),
    paymentStatus: z.enum(["verified", "collect_on_delivery"]).optional(),
  }),
  z.object({ orderId, to: z.literal("processing") }),
  shipOrderSchema,
  z.object({ orderId, to: z.literal("delivered") }),
  cancelOrderSchema,
  z.object({ orderId, to: z.literal("returned"), restock: z.boolean() }),
]);
export type AdminTransitionInput = z.input<typeof adminTransitionSchema>;

/** تمديد مهلة الحجز: ساعات من الآن، أو null = إيقاف الإلغاء التلقائي */
export const extendPaymentDueSchema = z.object({
  orderId,
  hours: z.number().int().min(1).max(720).nullable(),
});
export type ExtendPaymentDueInput = z.input<typeof extendPaymentDueSchema>;
