import "@/i18n/zod";
import { z } from "zod";
import { phoneSchema } from "@/features/checkout/schemas";

/** حقل اختياري بالفورم: "" (حقل فاضي) ← undefined، حتى ما ينحفظ نص فاضي */
const optional = <T extends z.ZodType>(schema: T) =>
  z
    .union([z.literal(""), schema])
    .optional()
    .transform((v) => (v === "" ? undefined : v) as z.output<T> | undefined);

const httpsUrl = z.url({ protocol: /^https$/, error: "invalid_https_url" }).max(500);

/** العربي إلزامي، التركي والإنجليزي اختياري لحد ما يتفعّلوا */
const localizedText = (max: number) =>
  z.object({
    ar: z.string().trim().min(1).max(max),
    tr: optional(z.string().trim().max(max)),
    en: optional(z.string().trim().max(max)),
  });

/** بيانات المتجر (settings.store_profile) — من لوحة الإعدادات */
export const storeProfileSchema = z.object({
  name: localizedText(100),
  phone: phoneSchema,
  whatsapp: phoneSchema,
  email: z.string().trim().toLowerCase().pipe(z.email()),
  address: localizedText(300),
  mapUrl: optional(httpsUrl),
  workingHours: localizedText(300),
  social: z.object({
    instagram: optional(httpsUrl),
    facebook: optional(httpsUrl),
    tiktok: optional(httpsUrl),
  }),
  footerText: localizedText(500),
  logoKey: optional(z.string().trim().max(300)),
});

export type StoreProfileFormInput = z.input<typeof storeProfileSchema>;
export type StoreProfileInput = z.output<typeof storeProfileSchema>;
