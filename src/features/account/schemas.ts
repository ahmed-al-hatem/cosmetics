import "@/i18n/zod";
import { z } from "zod";
import { addressFieldsSchema, phoneSchema } from "@/features/checkout/schemas";

/** عنوان محفوظ بالحساب: حقول عنوان الـ checkout نفسها + المستلم واسم اختياري */
export const addressSchema = addressFieldsSchema.extend({
  label: z.string().trim().max(40).optional(),
  fullName: z.string().trim().min(2).max(100),
  phone: phoneSchema,
  isDefault: z.boolean().default(false),
});

/** إضافة (بدون id) أو تعديل (مع id) */
export const saveAddressSchema = addressSchema.extend({
  id: z.number().int().positive().optional(),
});

export const addressIdSchema = z.number().int().positive();

export type SaveAddressFormInput = z.input<typeof saveAddressSchema>;
export type SaveAddressInput = z.output<typeof saveAddressSchema>;
