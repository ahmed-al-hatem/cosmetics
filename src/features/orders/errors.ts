/** أكواد الأخطاء (نقي: الواجهة واختبار ar.json بيستوردوه بدون @/db) */

export const ORDER_ERROR_CODES = [
  "PAYMENT_METHOD_DISABLED",
  "RATE_LIMITED",
  "LOGIN_REQUIRED",
  "ADDRESS_INVALID",
  "PRODUCT_UNAVAILABLE",
  "OUT_OF_STOCK",
  "SHIPPING_UNAVAILABLE",
  "NO_EXCHANGE_RATE",
  /** الإجمالي تغيّر عن اللي شافه الزبون (`expectedTotalTry`) — details: { expectedTotalTry, totalTry } */
  "PRICE_CHANGED",
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

export const TRANSITION_ERROR_CODES = [
  "ORDER_NOT_FOUND",
  "INVALID_TRANSITION",
  "TRACKING_REQUIRED",
  "CANCEL_REASON_REQUIRED",
  "PAYMENT_STATUS_REQUIRED",
  "NOT_AWAITING_PAYMENT",
  "INVALID_HOURS",
] as const;
export type TransitionErrorCode = (typeof TRANSITION_ERROR_CODES)[number];

/** تتبّع الطلب برقمه + الهاتف (`/track`). رقم أو هاتف غلط ← نفس الكود، بدون تلميح أيهما */
export const TRACK_ERROR_CODES = ["TRACK_NOT_FOUND", "RATE_LIMITED"] as const;
export type TrackErrorCode = (typeof TRACK_ERROR_CODES)[number];
