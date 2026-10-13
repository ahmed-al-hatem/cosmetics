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

/** الحالة الأولى حسب طريقة الدفع */
export const INITIAL_STATUS = {
  bank_transfer: "awaiting_payment", // بانتظار الدفع
  whatsapp: "awaiting_payment", //      يظهر بالواجهة: "بانتظار التأكيد"
  cod: "new",
} as const;
