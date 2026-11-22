import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { brands, categories, categoryTranslations } from "@/db/schema";
import { getAiRuntime } from "@/features/ai/server/settings";
import { AiRequestError, completeChat } from "@/lib/ai";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  AI_OUTPUT_MAX,
  buildProductCopyMessages,
  findClaimTerms,
  needsNotes,
  toPlainText,
} from "../ai-copy";
import { AppError } from "@/utils/app-error";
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
  model_not_found: "AI_MODEL_NOT_FOUND",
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
 *
 * سجل واحد لكل كبسة (`ai.product_copy`) بالمدة الكاملة ومراحلها، من بداية الـ action (`startedAt`):
 * `authMs` الجلسة والصلاحية، `prepMs` حد الأدمن + أسماء التصنيف والماركة (أول طلب بيصحّي Neon)،
 * `aiMs` النموذج مع المحاولات. `completeChat` بيسجّل كل محاولة لحالها (`ai.request`).
 */
export async function generateProductCopy(
  input: ProductCopyInput,
  adminId: string,
  startedAt = Date.now(),
): Promise<ProductCopyResult> {
  const timing = { authMs: Date.now() - startedAt, prepMs: 0, aiMs: 0 };
  let outcome = "ok";
  try {
    return await generate(input, adminId, timing);
  } catch (e) {
    outcome = e instanceof AppError ? e.code : "UNKNOWN";
    throw e;
  } finally {
    console.info(
      JSON.stringify({
        event: "ai.product_copy",
        field: input.field,
        ok: outcome === "ok",
        code: outcome,
        totalMs: Date.now() - startedAt,
        ...timing,
      }),
    );
  }
}

async function generate(
  input: ProductCopyInput,
  adminId: string,
  timing: { prepMs: number; aiMs: number },
): Promise<ProductCopyResult> {
  if (needsNotes(input.field) && !input.notes.trim()) throw new AiCopyError("AI_NEEDS_NOTES");

  const prepStarted = Date.now();
  // إعدادات اللوحة (مكاشة) — الاتصال والتشغيل والتعليمات والحد
  const runtime = await getAiRuntime();
  const connection = runtime.connection;
  if (!runtime.enabled || !connection) throw new AiCopyError("AI_NOT_CONFIGURED");
  const [allowed, category, brand] = await Promise.all([
    consumeRateLimit(`ai:product-copy:${adminId}`, {
      max: runtime.ratePer10Min,
      windowMs: 10 * 60_000,
    }),
    categoryLabel(input.categoryId),
    brandLabel(input.brandId),
  ]);
  timing.prepMs = Date.now() - prepStarted;
  if (!allowed) throw new AiCopyError("AI_RATE_LIMITED");
  const max = AI_OUTPUT_MAX[input.field];

  const aiStarted = Date.now();
  let raw: string;
  try {
    raw = await completeChat({
      connection,
      task: `product.${input.field}`,
      messages: buildProductCopyMessages(
        input.field,
        { name: input.name, brand, category, notes: input.notes },
        runtime.instructions,
      ),
      maxTokens: max.tokens,
      // المكونات نسخ حرفي — بدون إبداع
      temperature: input.field === "ingredients" ? 0 : 0.5,
    });
  } catch (e) {
    if (e instanceof AiRequestError) throw new AiCopyError(FAILURE_CODES[e.reason]);
    throw e;
  } finally {
    timing.aiMs = Date.now() - aiStarted;
  }

  const text = toPlainText(raw, max.chars);
  if (!text) throw new AiCopyError("AI_FAILED");
  return { text, claims: findClaimTerms(text, runtime.blockedTerms) };
}
