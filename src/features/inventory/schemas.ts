import "@/i18n/zod";
import { z } from "zod";
import {
  ADJUST_MAX_QUANTITY,
  ADJUST_NOTE_MAX,
  ADJUST_NOTE_MIN,
  MANUAL_MOVEMENT_TYPES,
  quantityFitsType,
} from "./admin";

/**
 * نافذة «تعديل المخزون» (canvas `A-Inventory`): الكمية موقّعة كما كتبها الأدمن ("12" أو "-3")،
 * نوع الحركة، والسبب (إلزامي — بيظهر بسجل الحركات). الـ action بياخد الناتج (رقم صحيح).
 */
export const stockAdjustSchema = z
  .object({
    variantId: z.number().int().positive(),
    type: z.enum(MANUAL_MOVEMENT_TYPES),
    quantity: z.string().transform((v, ctx) => {
      // "−" (ناقص يونيكود) و "+" من لوحة المفاتيح العربية
      const t = v.trim().replace(/−/g, "-");
      const n = /^[+-]?\d+$/.test(t) ? Number(t) : NaN;
      if (!Number.isSafeInteger(n) || n === 0 || Math.abs(n) > ADJUST_MAX_QUANTITY) {
        ctx.addIssue({ code: "custom", message: "invalid_adjust_quantity" });
        return z.NEVER;
      }
      return n;
    }),
    note: z
      .string()
      .trim()
      .min(ADJUST_NOTE_MIN, { message: "invalid_adjust_note" })
      .max(ADJUST_NOTE_MAX),
  })
  .superRefine((v, ctx) => {
    if (!quantityFitsType(v.type, v.quantity)) {
      ctx.addIssue({
        code: "custom",
        path: ["quantity"],
        message: v.quantity > 0 ? "invalid_adjust_sign_out" : "invalid_adjust_sign_in",
      });
    }
  });

export type StockAdjustFormInput = z.input<typeof stockAdjustSchema>;
export type StockAdjustInput = z.output<typeof stockAdjustSchema>;

/** «خلصت» على دفعة (أو إرجاعها) — الدفعات للعرض بس، ما بتغيّر الكمية */
export const batchDepletedSchema = z.object({
  batchId: z.number().int().positive(),
  depleted: z.boolean(),
});
