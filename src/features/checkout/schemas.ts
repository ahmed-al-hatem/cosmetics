import "@/i18n/zod";
import { z } from "zod";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { paymentMethodEnum } from "@/db/schema";
import { cartItemsSchema } from "@/features/cart/schemas";

/** أي صيغة رقم → E.164. بدون رمز دولة = تركيا */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const phone = parsePhoneNumberFromString(value, "TR");
    if (!phone?.isValid()) {
      ctx.addIssue({ code: "custom", message: "invalid_phone" });
      return z.NEVER;
    }
    return phone.number; // +905xxxxxxxxx
  });

export const addressFieldsSchema = z.object({
  provinceId: z.number().int().min(1).max(81),
  districtId: z.number().int().positive(),
  neighborhood: z.string().trim().min(2).max(120), // Mahalle
  street: z.string().trim().min(2).max(200), //       Cadde / Sokak
  buildingNo: z.string().trim().min(1).max(20),
  apartmentNo: z.string().trim().max(20).optional(),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}$/, "invalid_postal_code")
    .optional(),
  directions: z.string().trim().max(300).optional(),
});

export const checkoutSchema = z.object({
  /** يولّده المتصفح مرة لكل checkout — يمنع تكرار الطلب */
  idempotencyKey: z.uuid(),
  turnstileToken: z.string().min(1),

  /** العميل يرسل المتغير والكمية فقط — السعر يحسبه السيرفر */
  items: cartItemsSchema,

  /**
   * الإجمالي بالليرة اللي شافه الزبون بالملخص — للمقارنة بس (مش سعر): مختلف عن حساب السيرفر
   * ← PRICE_CHANGED وما بينعمل طلب. بدونه ما في مقارنة.
   */
  expectedTotalTry: z.number().int().nonnegative().optional(),

  paymentMethod: z.enum(paymentMethodEnum.enumValues),

  customer: z.object({
    fullName: z.string().trim().min(2).max(100),
    phone: phoneSchema,
    email: z.email().optional(),
  }),

  address: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("saved"), addressId: z.number().int().positive() }),
    z.object({
      kind: z.literal("new"),
      fields: addressFieldsSchema,
      saveToAccount: z.boolean().default(false),
    }),
  ]),

  note: z.string().trim().max(500).optional(),

  acceptTerms: z.literal(true), // عقد البيع عن بعد + المعلومات المسبقة
  acceptKvkk: z.literal(true),
});

/** قيم الفورم قبل التحويل (react-hook-form) */
export type CheckoutFormInput = z.input<typeof checkoutSchema>;
/** بعد التحقق والتحويل (الهاتف E.164، saveToAccount بقيمته الافتراضية) — للسيرفر */
export type CheckoutInput = z.output<typeof checkoutSchema>;
