import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { brands, categories, categoryTranslations } from "@/db/schema";
import { AiRequestError, completeChat, isAiConfigured } from "@/lib/ai";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  AI_COPY_LIMIT,
  AI_OUTPUT_MAX,
  buildProductCopyMessages,
  findClaimTerms,
  needsNotes,
  toPlainText,
} from "../ai-copy";
import { AiCopyError, type AiCopyErrorCode } from "../errors";
import type { ProductCopyInput } from "../schemas";

export type ProductCopyResult = {
  text: string;
  /** كلمات ادعاءات علاجية بالنص — الفورم بينبّه الأدمن يراجعها */
  claims: string[];
};

const FAILURE_CODES: Record<AiRequestError["reason"], AiCopyErrorCode> = {
  not_configured: "AI_NOT_CONFIGURED",
  timeout: "AI_TIMEOUT",
  rate_limited: "AI_BUSY",
  failed: "AI_FAILED",
  empty: "AI_FAILED",
  truncated: "AI_INCOMPLETE",
};

/** «التصنيف الأب › الفرعي» بالعربي، أو null */
async function categoryLabel(categoryId: number | null): Promise<string | null> {
  if (categoryId === null) return null;
  const nameOf = async (id: number) => {
    const [row] = await db
      .select({ name: categoryTranslations.name, parentId: categories.parentId })
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, "ar"),
        ),
      )
      .where(eq(categories.id, id));
    return row ?? null;
  };
  const leaf = await nameOf(categoryId);
  if (!leaf) return null;
  const parent = leaf.parentId === null ? null : await nameOf(leaf.parentId);
  return parent ? `${parent.name} › ${leaf.name}` : leaf.name;
}

async function brandLabel(brandId: number | null): Promise<string | null> {
  if (brandId === null) return null;
  const [row] = await db
    .select({ name: brands.name, nameAr: brands.nameAr })
    .from(brands)
    .where(eq(brands.id, brandId));
  if (!row) return null;
  return row.nameAr ? `${row.name} (${row.nameAr})` : row.name;
}

/**
 * نص حقل واحد بفورم المنتج (الوصف، طريقة الاستخدام، تنسيق المكونات). الأدمن بيراجعه قبل الحفظ —
 * ولا شي بينكتب بالـ DB هون. الترتيب: إعداد ← مدخلات ← حد الأدمن ← النموذج ← تنظيف + فحص ادعاءات.
 */
export async function generateProductCopy(
  input: ProductCopyInput,
  adminId: string,
): Promise<ProductCopyResult> {
  if (!isAiConfigured()) throw new AiCopyError("AI_NOT_CONFIGURED");
  if (needsNotes(input.field) && !input.notes.trim()) throw new AiCopyError("AI_NEEDS_NOTES");
  if (!(await consumeRateLimit(`ai:product-copy:${adminId}`, AI_COPY_LIMIT))) {
    throw new AiCopyError("AI_RATE_LIMITED");
  }

  const [category, brand] = await Promise.all([
    categoryLabel(input.categoryId),
    brandLabel(input.brandId),
  ]);
  const max = AI_OUTPUT_MAX[input.field];

  let raw: string;
  try {
    raw = await completeChat({
      task: `product.${input.field}`,
      messages: buildProductCopyMessages(input.field, {
        name: input.name,
        brand,
        category,
        notes: input.notes,
      }),
      maxTokens: max.tokens,
      // المكونات نسخ حرفي — بدون إبداع
      temperature: input.field === "ingredients" ? 0 : 0.5,
    });
  } catch (e) {
    if (e instanceof AiRequestError) throw new AiCopyError(FAILURE_CODES[e.reason]);
    throw e;
  }

  const text = toPlainText(raw, max.chars);
  if (!text) throw new AiCopyError("AI_FAILED");
  return { text, claims: findClaimTerms(text) };
}
