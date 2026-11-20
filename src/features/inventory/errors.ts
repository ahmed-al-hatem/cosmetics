import { AppError } from "@/utils/app-error";

/**
 * تعديل المخزون من اللوحة (نقي). `STOCK_BELOW_RESERVED`: الموجود بعد التعديل أقل من المحجوز
 * لطلبات (details: `{ reserved, onHand }`) — نفس كود فورم المنتج.
 */
export const INVENTORY_ERROR_CODES = [
  "VARIANT_NOT_FOUND",
  "STOCK_BELOW_RESERVED",
  "BATCH_NOT_FOUND",
] as const;
export type InventoryErrorCode = (typeof INVENTORY_ERROR_CODES)[number];

export class InventoryError extends AppError<InventoryErrorCode> {}
