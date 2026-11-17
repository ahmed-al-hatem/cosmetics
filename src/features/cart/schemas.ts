import "@/i18n/zod";
import { z } from "zod";
import { CART_MAX_LINES, CART_MAX_QUANTITY } from "./constants";

/** العميل يرسل المتغير والكمية فقط — السعر يحسبه السيرفر */
export const cartItemSchema = z.object({
  variantId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(CART_MAX_QUANTITY),
});

/** مشترك بين priceCartAction و checkoutSchema.items */
export const cartItemsSchema = z.array(cartItemSchema).min(1).max(CART_MAX_LINES);

/** مدخل priceCartAction: البنود، والولاية بالـ checkout (أجرة الشحن النهائية) */
export const priceCartInputSchema = z.object({
  items: cartItemsSchema,
  provinceId: z.number().int().min(1).max(81).optional(),
});

export type CartItem = z.output<typeof cartItemSchema>;
