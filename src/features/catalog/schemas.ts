import "@/i18n/zod";
import { z } from "zod";
import { slugifyArabic } from "@/utils/arabic";
import { parseUsdCents } from "@/utils/money";
import {
  PRODUCT_IMAGE_KEY_RE,
  PRODUCT_MAX_IMAGES,
  PRODUCT_MAX_STOCK,
  PRODUCT_MAX_VARIANTS,
  parseExpiryMonth,
} from "./admin";
import { AI_COPY_FIELDS, AI_NOTES_MAX } from "./ai-copy";
import { isReservedSlug } from "./slugs";

/**
 * فورم المنتج باللوحة (canvas `M-Add`). القيم نصوص كما كتبها الأدمن (`z.input`)، والـ action بياخد
 * الناتج (`z.output`): سنت، أعداد صحيحة، null للفاضي. الأسعار بالدولار (سنت) — الليرة من سعر الصرف.
 *
 * المسودة والنشر بنفس الشروط (الاسم، التصنيف، سعر كل حجم — الـ DB بيطلبهم: `category_id NOT NULL`
 * و `price_positive`)؛ النشر بيزيد صورة واحدة على الأقل.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

/** "" ← null؛ رقم صحيح بين min و max، وإلا `message` */
const optionalInt = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = /^\d+$/.test(v) ? Number(v) : NaN;
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return n;
    });

const variantSchema = z.object({
  /** متغير موجود (تعديل). بدون id ← حجم جديد */
  id: z.number().int().positive().optional(),
  label: z.string().trim().max(40),
  price: z.string().transform((v, ctx) => {
    const cents = parseUsdCents(v);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: "invalid_price" });
      return z.NEVER;
    }
    return cents;
  }),
  compareAt: z.string().transform((v, ctx) => {
    if (v.trim() === "") return null;
    const cents = parseUsdCents(v);
    if (cents === null || cents <= 0) {
      ctx.addIssue({ code: "custom", message: "invalid_price" });
      return z.NEVER;
    }
    return cents;
  }),
  /** الكمية الموجودة بالمحل (stockOnHand) بعد الحفظ */
  stock: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const n = v === "" ? 0 : /^\d+$/.test(v) ? Number(v) : NaN;
      if (!Number.isInteger(n) || n > PRODUCT_MAX_STOCK) {
        ctx.addIssue({ code: "custom", message: "invalid_quantity" });
        return z.NEVER;
      }
      return n;
    }),
  /** الكمية لما انفتح الفورم (تعديل) — إذا تغيّرت بالـ DB من وقتها ← STOCK_CHANGED */
  stockBefore: z.number().int().min(0).optional(),
});

export const productImageSchema = z.object({
  storageKey: z.string().regex(PRODUCT_IMAGE_KEY_RE),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type ProductImageInput = z.infer<typeof productImageSchema>;

export const productFormSchema = z
  .object({
    /** منتج موجود (تعديل) */
    id: z.number().int().positive().optional(),
    intent: z.enum(["draft", "publish"]),
    name: z.string().trim().min(3, { message: "invalid_product_name" }).max(120),
    categoryId: z
      .number()
      .int()
      .positive()
      .nullable()
      .transform((v, ctx) => {
        if (v === null) {
          ctx.addIssue({ code: "custom", message: "invalid_category" });
          return z.NEVER;
        }
        return v;
      }),
    brandId: z.number().int().positive().nullable(),
    hasVariants: z.boolean(),
    variants: z.array(variantSchema).min(1).max(PRODUCT_MAX_VARIANTS),
    description: optionalText(5000),
    usage: optionalText(5000),
    ingredients: optionalText(5000),
    warnings: optionalText(2000),
    lowStockThreshold: optionalInt(0, 9999, "invalid_quantity"),
    /** MM/YYYY ← آخر يوم بالشهر (`stock_batches.expiry_date`) للكمية المضافة بهالحفظ */
    expiry: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (v === "") return null;
        const date = parseExpiryMonth(v);
        if (!date) {
          ctx.addIssue({ code: "custom", message: "invalid_expiry" });
          return z.NEVER;
        }
        return date;
      }),
    /** الديسي (numeric 6,2) — نص للـ DB بدون float */
    desi: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (v === "") return null;
        const match = /^(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(v);
        if (!match || (Number(match[1]) === 0 && Number(match[2] ?? 0) === 0)) {
          ctx.addIssue({ code: "custom", message: "invalid_desi" });
          return z.NEVER;
        }
        return match[2] ? `${match[1]}.${match[2]}` : match[1];
      }),
    isFeatured: z.boolean(),
    /** بالترتيب — الأولى هي الرئيسية (`sort_order` 0) */
    images: z.array(productImageSchema).max(PRODUCT_MAX_IMAGES),
  })
  .superRefine((p, ctx) => {
    if (!p.hasVariants && p.variants.length !== 1) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "invalid_variants" });
    }
    const ids = p.variants.flatMap((v) => (v.id ? [v.id] : []));
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["variants"], message: "invalid_variants" });
    }
    p.variants.forEach((v, i) => {
      if (p.hasVariants && v.label === "") {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "label"],
          message: "invalid_variant_label",
        });
      }
      if (v.compareAt !== null && v.compareAt <= v.price) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "compareAt"],
          message: "invalid_compare_price",
        });
      }
    });
    if (new Set(p.images.map((i) => i.storageKey)).size !== p.images.length) {
      ctx.addIssue({ code: "custom", path: ["images"], message: "invalid_images" });
    }
    if (p.intent === "publish" && p.images.length === 0) {
      ctx.addIssue({ code: "custom", path: ["images"], message: "invalid_images_required" });
    }
  });

export type ProductFormInput = z.input<typeof productFormSchema>;
export type ProductInput = z.output<typeof productFormSchema>;

/** نجمة «مميز» بالقائمة */
export const productFeaturedSchema = z.object({
  productId: z.number().int().positive(),
  featured: z.boolean(),
});

/** أرشفة (← 404 بالمتجر) أو إرجاع المؤرشف كمسودة */
export const productStatusSchema = z.object({
  productId: z.number().int().positive(),
  status: z.enum(["archived", "draft"]),
});

/* ── التصنيفات والماركات (جلسة 8.3) ── */

export const SLUG_MAX = 80;

/**
 * slug من الحقل، أو من الاسم إذا الحقل فاضي — بنفس قواعد `slugifyArabic` (مسافة ← شرطة).
 * تصنيف محجوز (`/cart`، `/منتجات`…) ← `invalid_slug_reserved`: كان رح يختفي ورا الصفحة الثابتة.
 */
function slugFrom(
  { name, slug }: { name: string; slug: string },
  ctx: z.RefinementCtx,
  reserved: boolean,
): string {
  const value = slugifyArabic(slug.trim() === "" ? name : slug);
  if (value === "" || value.length > SLUG_MAX) {
    ctx.addIssue({ code: "custom", path: ["slug"], message: "invalid_slug" });
    return z.NEVER;
  }
  if (reserved && isReservedSlug(value)) {
    ctx.addIssue({ code: "custom", path: ["slug"], message: "invalid_slug_reserved" });
    return z.NEVER;
  }
  return value;
}

/** صورة التصنيف على الـ bucket العام — من `uploadCategoryImageAction` بس */
export const CATEGORY_IMAGE_KEY = /^categories\/[0-9a-f-]{36}\.webp$/;

export const categoryFormSchema = z
  .object({
    /** تصنيف موجود (تعديل) */
    id: z.number().int().positive().optional(),
    name: z.string().trim().min(2, { message: "invalid_category_name" }).max(60),
    /** فاضي ← من الاسم */
    slug: z.string().max(SLUG_MAX * 2),
    /** null ← مستوى أول */
    parentId: z.number().int().positive().nullable(),
    description: optionalText(2000),
    metaTitle: optionalText(70),
    metaDescription: optionalText(170),
    /** مربع التصنيف بالرئيسية. فاضي ← بدون صورة */
    imageKey: z
      .union([z.literal(""), z.string().regex(CATEGORY_IMAGE_KEY)])
      .optional()
      .transform((v) => v || null),
  })
  .transform((c, ctx) => ({ ...c, slug: slugFrom(c, ctx, true) }));

export type CategoryFormInput = z.input<typeof categoryFormSchema>;
export type CategoryInput = z.output<typeof categoryFormSchema>;

/** سهم الترتيب بين الإخوة */
export const categoryMoveSchema = z.object({
  categoryId: z.number().int().positive(),
  direction: z.enum(["up", "down"]),
});

/** أرشفة (التصنيف ومنتجاته بيختفوا من المتجر) أو إرجاع */
export const categoryActiveSchema = z.object({
  categoryId: z.number().int().positive(),
  active: z.boolean(),
});

/** شعار الماركة على الـ bucket العام — من `uploadBrandLogoAction` بس */
export const BRAND_LOGO_KEY = /^brands\/[0-9a-f-]{36}\.webp$/;

export const brandFormSchema = z
  .object({
    id: z.number().int().positive().optional(),
    /** كما على العبوة (La Roche-Posay) */
    name: z.string().trim().min(2, { message: "invalid_brand_name" }).max(80),
    nameAr: optionalText(80),
    /** فاضي ← من الاسم. تحت `/ماركات/` فما في تعارض مع صفحات ثابتة */
    slug: z.string().max(SLUG_MAX * 2),
    /** بصفحة الماركة وصورة المشاركة. فاضي ← بدون شعار */
    logoKey: z
      .union([z.literal(""), z.string().regex(BRAND_LOGO_KEY)])
      .optional()
      .transform((v) => v || null),
  })
  .transform((b, ctx) => ({ ...b, slug: slugFrom(b, ctx, false) }));

export type BrandFormInput = z.input<typeof brandFormSchema>;
export type BrandInput = z.output<typeof brandFormSchema>;

export const brandDeleteSchema = z.object({ brandId: z.number().int().positive() });

/** مساعد الكتابة بفورم المنتج — الأسماء بتنقرا من الـ DB بالـ ids (ما منثق بأسماء من المتصفح) */
export const productCopySchema = z.object({
  field: z.enum(AI_COPY_FIELDS),
  name: z.string().trim().min(1).max(200),
  categoryId: z.number().int().positive().nullable(),
  brandId: z.number().int().positive().nullable(),
  notes: z.string().max(AI_NOTES_MAX),
});
export type ProductCopyInput = z.infer<typeof productCopySchema>;
