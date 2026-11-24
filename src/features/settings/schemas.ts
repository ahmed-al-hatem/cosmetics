import "@/i18n/zod";
import { z } from "zod";
import { phoneSchema } from "@/features/checkout/schemas";
import { parseUsdCents } from "@/utils/money";
import { istanbulInputToIso } from "./banner-schedule";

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

/** نص بكل اللغات، العربي ممكن يكون فاضي (حقل لسا ما تعبّى) */
const localizedTextOrEmpty = (max: number) =>
  z.object({
    ar: z.string().trim().max(max),
    tr: optional(z.string().trim().max(max)),
    en: optional(z.string().trim().max(max)),
  });

/** "" بيضل "" (لسا ما تعبّى)، غير هيك لازم يمرق من `schema` (برسالته هو) */
const blankOr = (schema: z.ZodType<string, string>) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return "";
      const r = schema.safeParse(v);
      if (r.success) return r.data;
      for (const issue of r.error.issues) ctx.addIssue({ code: "custom", message: issue.message });
      return z.NEVER;
    });

/**
 * بيانات المتجر (settings.store_profile) — من لوحة الإعدادات. الاسم بس إلزامي: الباقي بيتعبّى
 * لما توصل القيم الحقيقية من صاحب المتجر (الفوتر بيخفي الفاضي)، وحفظ سعر الصرف ما بيستنّاهم.
 */
export const storeProfileSchema = z.object({
  name: localizedText(100),
  phone: blankOr(phoneSchema),
  whatsapp: blankOr(phoneSchema),
  email: blankOr(z.string().trim().toLowerCase().pipe(z.email())),
  address: localizedTextOrEmpty(300),
  mapUrl: optional(httpsUrl),
  workingHours: localizedTextOrEmpty(300),
  social: z.object({
    instagram: optional(httpsUrl),
    facebook: optional(httpsUrl),
    tiktok: optional(httpsUrl),
  }),
  footerText: localizedTextOrEmpty(500),
  logoKey: optional(z.string().trim().max(300)),
});

export type StoreProfileFormInput = z.input<typeof storeProfileSchema>;
export type StoreProfileInput = z.output<typeof storeProfileSchema>;

/** نص اختياري بكل اللغات: العربي الفاضي ← الحقل كله undefined */
const optionalLocalizedText = (max: number) =>
  z
    .object({
      ar: z.string().trim().max(max),
      tr: optional(z.string().trim().max(max)),
      en: optional(z.string().trim().max(max)),
    })
    .optional()
    .transform((v) => (v?.ar ? v : undefined));

/** وقت بتوقيت إسطنبول من `datetime-local` ← ISO. "" ← null (بدون حد) */
const istanbulDateTime = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const iso = istanbulInputToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "invalid_datetime" });
      return z.NEVER;
    }
    return iso;
  });

/** صورة البانر: مفتاح رفعه `uploadBannerImageAction` بس (ما منقبل أي مفتاح تاني بالـ bucket) */
export const BANNER_IMAGE_KEY = /^banners\/[0-9a-f-]{36}\.webp$/;

/** بانر الرئيسية (settings.home_banner). العنوان والزر إلزاميين لما يكون مفعّل بس */
export const homeBannerSchema = z
  .object({
    enabled: z.boolean(),
    badge: optionalLocalizedText(30),
    headline: optionalLocalizedText(30),
    title: localizedTextOrEmpty(80),
    note: optionalLocalizedText(120),
    cta: localizedTextOrEmpty(30),
    target: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("all") }),
      z.object({ kind: z.literal("category"), categoryId: z.coerce.number().int().positive() }),
      z.object({ kind: z.literal("product"), productId: z.coerce.number().int().positive() }),
    ]),
    theme: z.enum(["brand", "buy", "sale", "dark"]).default("brand"),
    align: z.enum(["start", "center"]).default("start"),
    size: z.enum(["compact", "large"]).default("compact"),
    button: z.enum(["light", "buy"]).default("light"),
    imageKey: optional(z.string().regex(BANNER_IMAGE_KEY)),
    imageLayout: z.enum(["background", "side"]).default("background"),
    startsAt: istanbulDateTime,
    endsAt: istanbulDateTime,
  })
  .superRefine((b, ctx) => {
    if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "invalid_banner_schedule" });
    }
    if (!b.enabled) return;
    for (const key of ["title", "cta"] as const) {
      if (!b[key].ar)
        ctx.addIssue({ code: "custom", path: [key, "ar"], message: "invalid_required" });
    }
  });

export type HomeBannerFormInput = z.input<typeof homeBannerSchema>;
export type HomeBannerInput = z.output<typeof homeBannerSchema>;

/* ───────────── صفحة الإعدادات (/admin/settings) ───────────── */

const USD_TEXT = /^\d{1,6}(?:[.,]\d{1,2})?$/;

/** مبلغ بالدولار كنص من الفورم ← سنت. "" ← null (ما في) */
const usdTextOrNull = z
  .string()
  .trim()
  .refine((v) => v === "" || USD_TEXT.test(v), { message: "invalid_usd" })
  .transform((v) => (v === "" ? null : (parseUsdCents(v) as number)));

/** مهلة الحجز بالساعات: "" ← null (بدون إلغاء تلقائي)، غير هيك 1–720 */
const hoursOrNull = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && +v >= 1 && +v <= 720), {
    message: "invalid_hours",
  })
  .transform((v) => (v === "" ? null : Number(v)));

/** سعر الصرف: رقم موجب بأربع خانات عشرية كحد أقصى ← نص numeric مطبّع ("50.0000") */
export const exchangeRateSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(",", "."))
  .refine((v) => /^\d{1,6}(?:\.\d{1,4})?$/.test(v) && Number(v) > 0, {
    message: "invalid_rate",
  })
  .transform((v) => Number(v).toFixed(4));

/** chat id تيليجرام: رقم (ممكن سالب للمجموعات) أو @قناة. "" = بدون تنبيهات */
export const telegramChatIdSchema = z
  .string()
  .trim()
  .max(64)
  .refine((v) => v === "" || /^-?\d{3,20}$/.test(v) || /^@[A-Za-z0-9_]{4,32}$/.test(v), {
    message: "invalid_chat_id",
  });

/**
 * فورم صفحة الإعدادات كلها (شريط «حفظ التغييرات» واحد). الحسابات البنكية وحسابات الأدمن
 * إلهم actions لحالهم (بتنحفظ فوراً).
 */
export const settingsFormSchema = z
  .object({
    profile: storeProfileSchema,
    rate: exchangeRateSchema,
    shipping: z.object({
      mode: z.enum(["flat", "table"]),
      flatRate: usdTextOrNull,
      freeThreshold: usdTextOrNull,
    }),
    payments: z.object({
      bank_transfer: z.boolean(),
      whatsapp: z.boolean(),
      cod: z.boolean(),
      bankHours: hoursOrNull,
      whatsappHours: hoursOrNull,
    }),
    telegram: z.object({
      chatId: telegramChatIdSchema,
      newOrder: z.boolean(),
      receipt: z.boolean(),
      lowStock: z.boolean(),
      dueSoon: z.boolean(),
    }),
    banner: homeBannerSchema,
  })
  .superRefine((v, ctx) => {
    if (v.shipping.mode === "flat" && v.shipping.flatRate == null) {
      ctx.addIssue({ code: "custom", path: ["shipping", "flatRate"], message: "invalid_required" });
    }
    if (!v.payments.bank_transfer && !v.payments.whatsapp && !v.payments.cod) {
      ctx.addIssue({ code: "custom", path: ["payments", "root"], message: "invalid_no_payment" });
    }
    // طلب واتساب بيفتح محادثة مع رقم المتجر — بدونه الطريقة ما بتشتغل
    if (v.payments.whatsapp && !v.profile.whatsapp) {
      ctx.addIssue({
        code: "custom",
        path: ["profile", "whatsapp"],
        message: "invalid_whatsapp_needed",
      });
    }
  });

export type SettingsFormInput = z.input<typeof settingsFormSchema>;
export type SettingsInput = z.output<typeof settingsFormSchema>;

/** IBAN: فراغات بتنشال، أحرف كبيرة، شكل عام (حرفين + رقمين + 11–30) — التركي 26 خانة */
const ibanSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .refine(
    (v) => /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(v) && (!v.startsWith("TR") || v.length === 26),
    {
      message: "invalid_iban",
    },
  );

/** حساب بنكي (bank_accounts). لازم IBAN أو رقم حساب */
export const bankAccountSchema = z
  .object({
    id: z.number().int().positive().optional(),
    bankName: z.string().trim().min(1).max(100),
    accountHolder: z.string().trim().min(1).max(150),
    iban: z.union([
      z
        .string()
        .trim()
        .length(0)
        .transform(() => null),
      ibanSchema,
    ]),
    accountNumber: z
      .string()
      .trim()
      .max(40)
      .transform((v) => v || null),
    currency: z.enum(["TRY", "USD", "EUR"]),
    instructions: z
      .string()
      .trim()
      .max(300)
      .transform((v) => v || null),
    isActive: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (!v.iban && !v.accountNumber) {
      ctx.addIssue({ code: "custom", path: ["iban"], message: "invalid_iban_or_account" });
    }
  });

export type BankAccountFormInput = z.input<typeof bankAccountSchema>;
export type BankAccountInput = z.output<typeof bankAccountSchema>;

export const bankAccountIdSchema = z.object({ id: z.number().int().positive() });
export const adminIdSchema = z.object({ userId: z.string().min(1).max(100) });
/** إضافة أدمن: إيميل حساب موجود (الشخص بيسجّل من /register أولاً — ما حدا بيحدد كلمة سر غيره) */
export const addAdminSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "invalid_required").max(254).pipe(z.email()),
});
export type AddAdminFormInput = z.input<typeof addAdminSchema>;
export type AddAdminInput = z.output<typeof addAdminSchema>;
export const telegramTestSchema = z.object({
  chatId: telegramChatIdSchema.refine(Boolean, "invalid_required"),
});
