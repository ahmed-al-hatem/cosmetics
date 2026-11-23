import type { orderStatusEnum } from "@/db/schema";

/** نقي (مش server): الواجهة بتحتاجه لتعرض الأزرار المسموحة */

type OrderStatus = (typeof orderStatusEnum.enumValues)[number];

/** مسار الحالات المسموح — أي انتقال غيره يُرفض بالسيرفر */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ["new", "cancelled"],
  new: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

/**
 * الانتقال بيغيّر **المتاح** (onHand − reserved) اللي بيبيّن بالمتجر (متوفر / كمية محدودة / نفد)؟
 * الإلغاء بيفك الحجز، والإرجاع للرف بيزيد الموجود. الشحن بينقص الاثنين سوا (المتاح ما بيتغيّر)،
 * والتسليم بيغيّر `salesCount` بس.
 */
export function changesAvailability(to: OrderStatus, opts: { restock?: boolean } = {}): boolean {
  return to === "cancelled" || (to === "returned" && opts.restock !== false);
}

/** الحالة الأولى حسب طريقة الدفع */
export const INITIAL_STATUS = {
  bank_transfer: "awaiting_payment", // بانتظار الدفع
  whatsapp: "awaiting_payment", //      يظهر بالواجهة: "بانتظار التأكيد"
  cod: "new",
} as const;
