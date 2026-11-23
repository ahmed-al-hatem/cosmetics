import { AppError } from "@/utils/app-error";

/**
 * جدول الشحن باللوحة (نقي).
 * - `SHIPPING_ZONE_NOT_FOUND`: منطقة بالفورم انحذفت من أدمن تاني ← حدّث الصفحة.
 * - `SHIPPING_PROVINCES_MISSING`: ولايات بلا منطقة (`details.count`) — الزبون فيها ما بيقدر يطلب
 *   (`SHIPPING_UNAVAILABLE` بالـ checkout بوضع الجدول)، فالحفظ بيطلب كل الولايات.
 */
export const SHIPPING_ERROR_CODES = [
  "SHIPPING_ZONE_NOT_FOUND",
  "SHIPPING_PROVINCES_MISSING",
] as const;
export type ShippingErrorCode = (typeof SHIPPING_ERROR_CODES)[number];

export class ShippingAdminError extends AppError<ShippingErrorCode> {}
