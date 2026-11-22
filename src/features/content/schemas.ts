import "@/i18n/zod";
import { z } from "zod";
import { slugifyArabic } from "@/utils/arabic";
import { PAGE_BODY_MAX, PAGE_SLUG_MAX, PAGE_TITLE_MAX } from "./pages";

/**
 * فورم الصفحة باللوحة. `intent`: «حفظ كمسودة» أو «نشر». الـ slug فاضي ← من العنوان
 * (`slugifyArabic`)؛ صفحة النظام بتتجاهله (رابطها ثابت). النشر بده نص.
 */
export const pageFormSchema = z
  .object({
    /** صفحة موجودة (تعديل) */
    id: z.number().int().positive().optional(),
    title: z.string().trim().min(2, { message: "invalid_page_title" }).max(PAGE_TITLE_MAX),
    slug: z.string().max(PAGE_SLUG_MAX * 2),
    body: z.string().max(PAGE_BODY_MAX),
    intent: z.enum(["draft", "publish"]),
  })
  .transform((p, ctx) => {
    const slug = slugifyArabic(p.slug.trim() === "" ? p.title : p.slug);
    if (slug === "" || slug.length > PAGE_SLUG_MAX) {
      ctx.addIssue({ code: "custom", path: ["slug"], message: "invalid_slug" });
      return z.NEVER;
    }
    const body = p.body.replace(/\r\n?/g, "\n").trim();
    if (p.intent === "publish" && body === "") {
      ctx.addIssue({ code: "custom", path: ["body"], message: "invalid_page_body" });
      return z.NEVER;
    }
    return { ...p, slug, body };
  });

export type PageFormInput = z.input<typeof pageFormSchema>;
export type PageInput = z.output<typeof pageFormSchema>;

/** «إيقاف» (404) أو «إعادة النشر» للنسخة المنشورة كما هي */
export const pageStatusSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["published", "disabled"]),
});

export const pageIdSchema = z.object({ id: z.number().int().positive() });
