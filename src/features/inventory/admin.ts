import type { stockMovementTypeEnum } from "@/db/schema";

/**
 * المخزون باللوحة (`/admin/inventory`, canvas `A-Inventory`) — منطق نقي: فلاتر سجل الحركات
 * بالرابط وقواعد التعديل اليدوي.
 */

export type StockMovementType = (typeof stockMovementTypeEnum.enumValues)[number];

export const INVENTORY_MOVES_PAGE_SIZE = 25;
/** أقصى صفوف بجدول «يحتاج تعبئة» وجدول الدفعات (الباقي بالعدّاد) */
export const INVENTORY_LIST_LIMIT = 50;
/** أقصى تغيير بتعديل يدوي واحد (حماية من خطأ كتابة متل 1000000) */
export const ADJUST_MAX_QUANTITY = 100_000;
export const ADJUST_NOTE_MIN = 3;
export const ADJUST_NOTE_MAX = 300;

/**
 * أنواع التعديل اليدوي وإشارة الكمية المسموحة: التوريد بيزيد بس، البيع بالمحل والتالف والمنتهي
 * بينقصوا بس، والجرد بالاتجاهين. حركات الطلبات (حجز، شحن…) ما بتنعمل يدوياً.
 */
export const MANUAL_MOVEMENT_TYPES = [
  "restock",
  "count_adjustment",
  "store_sale",
  "damaged",
  "expired",
] as const satisfies readonly StockMovementType[];
export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];

const SIGN: Record<ManualMovementType, "in" | "out" | "both"> = {
  restock: "in",
  count_adjustment: "both",
  store_sale: "out",
  damaged: "out",
  expired: "out",
};

export const movementSign = (type: ManualMovementType) => SIGN[type];

/** الكمية (موقّعة، مش صفر) بتناسب نوع الحركة */
export function quantityFitsType(type: ManualMovementType, quantity: number): boolean {
  if (!Number.isInteger(quantity) || quantity === 0) return false;
  const sign = SIGN[type];
  return sign === "both" || (sign === "in" ? quantity > 0 : quantity < 0);
}

/* ───────────────────────── الرابط ───────────────────────── */

export type InventoryQuery = { page: number; variant: number | null };

type RawParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const positiveInt = (v: string) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** `?page=&variant=` ← فلاتر صالحة (أي قيمة غريبة ← الافتراضي) */
export function parseInventoryQuery(params: RawParams): InventoryQuery {
  return {
    page: positiveInt(first(params.page)) ?? 1,
    variant: positiveInt(first(params.variant)),
  };
}

export function inventoryHref(query: Partial<InventoryQuery>): Record<string, string> {
  const out: Record<string, string> = {};
  if (query.variant) out.variant = String(query.variant);
  if (query.page && query.page > 1) out.page = String(query.page);
  return out;
}

/** لون شارة الدفعة: منتهية أو خلال 30 يوماً ← أحمر، غير هيك ← أصفر */
export const expiryTone = (daysLeft: number) => (daysLeft <= 30 ? "error" : "warning");
