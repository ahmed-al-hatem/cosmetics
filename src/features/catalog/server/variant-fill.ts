import "server-only";
import { asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { categories, productImages, settings, type HomeBanner } from "@/db/schema";
import { getStorage } from "@/lib/storage";
import { VARIANT_FILL_BUDGET_MS, VARIANT_FILL_CONCURRENCY } from "@/features/catalog/constants";
import {
  VARIANT_WIDTHS,
  variantKey,
  variantWidths,
  type VariantKind,
} from "@/features/catalog/image-variants";
import { generateVariants } from "./image-variants";

/**
 * cron النسخ الناقصة (issue #5): بيلاقي كل صورة أصلية مستعملة بالداتابيز وناقصها نسخة على R2،
 * وبيعمل الناقص بس، بدفعات محدودة بالوقت. هو نفسه الـ backfill للصور القديمة (قبل #4) وشبكة
 * الأمان اليومية لأي نسخة فاتت `after()` وقت الرفع.
 *
 * - المصدر هو الداتابيز (SELECT بس)، مش قائمة الـ bucket: الملفات اليتيمة ورفعات الـ preview ما بتنلمس.
 * - الـ bucket بينقرأ بس لنعرف أي نسخ موجودة. ما بينكتب إلا مفاتيح نسخ، والأصلية ما بتنلمس.
 * - بدون cursor ولا قفل: كل تشغيل بيحسب الناقص من جديد، فتشغيل وقف بالنص أو انعاد مرتين ما بيضر.
 */

export type VariantFillSummary = {
  dryRun: boolean;
  /** مفاتيح أصلية من الداتابيز إلها نسخ */
  originals: number;
  /** أصليات كل نسخها موجودة ببداية التشغيل */
  complete: number;
  /** أصليات ناقصها نسخة وحدة على الأقل ببداية التشغيل */
  pending: number;
  /** عدد ملفات النسخ الناقصة ببداية التشغيل */
  missingVariants: number;
  /** أصليات انعالجت بهالتشغيل */
  processed: number;
  /** نسخ انعملت بالتصغير / انحفظت كنسخة من الأصلية / فشلت */
  written: number;
  copied: number;
  failed: number;
  /** مفتاح بالداتابيز والأصلية مش موجودة على R2 (مشكلة بيانات، مش نسخ) */
  missingOriginal: number;
  /** الوقت خلص وفي شغل باقي ← شغّله كمان مرة لحد ما يصير false */
  remaining: boolean;
};

export type PendingImage = { key: string; missing: number[] };

/** البادئات اللي إلها نسخ (`products/`، `categories/`، `banners/`) — بتنقرأ من الـ bucket مرة وحدة لكل وحدة */
const VARIANT_PREFIXES = (Object.keys(VARIANT_WIDTHS) as VariantKind[]).map((kind) => `${kind}/`);

/**
 * بيرتّب ويصفّي مفاتيح الداتابيز: البانرات، بعدين التصنيفات، بعدين المنتجات (الأوضح بالموقع أول)،
 * كل مجموعة مرتبة بالمفتاح. مكرر ← مرة وحدة، بدون عروض (شعار ماركة) ← بينشال،
 * مش `.webp` ← بينسجل وبينشال (`variantKey` بيرمي عليه).
 */
export function orderSourceKeys(groups: {
  banners: (string | null | undefined)[];
  categories: (string | null | undefined)[];
  products: (string | null | undefined)[];
}): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const group of [groups.banners, groups.categories, groups.products]) {
    const keys = group.filter((k): k is string => typeof k === "string" && k.length > 0).sort();
    for (const key of keys) {
      if (seen.has(key)) continue;
      seen.add(key);
      if (variantWidths(key).length === 0) continue;
      if (!key.endsWith(".webp")) {
        console.error("image variants: bad key", { key });
        continue;
      }
      out.push(key);
    }
  }
  return out;
}

/** مفاتيح الصور الأصلية اللي بيعرضها الموقع: صور المنتجات، صور التصنيفات، صورة بانر الرئيسية. SELECT بس */
export async function listVariantSourceKeys(): Promise<string[]> {
  const [bannerRows, categoryRows, productRows] = await Promise.all([
    db.select({ value: settings.value }).from(settings).where(eq(settings.key, "home_banner")),
    db
      .select({ key: categories.imageKey })
      .from(categories)
      .where(isNotNull(categories.imageKey))
      .orderBy(asc(categories.imageKey)),
    db
      .selectDistinct({ key: productImages.storageKey })
      .from(productImages)
      .orderBy(asc(productImages.storageKey)),
  ]);
  const banner = bannerRows[0]?.value as Partial<HomeBanner> | undefined;
  return orderSourceKeys({
    banners: [banner?.imageKey],
    categories: categoryRows.map((r) => r.key),
    products: productRows.map((r) => r.key),
  });
}

/** نقي: لكل مفتاح العروض اللي نسختها مش موجودة. المفاتيح الكاملة ما بتطلع */
export function planMissingVariants(keys: string[], existing: ReadonlySet<string>): PendingImage[] {
  const pending: PendingImage[] = [];
  for (const key of keys) {
    const missing = variantWidths(key).filter((w) => !existing.has(variantKey(key, w)));
    if (missing.length > 0) pending.push({ key, missing });
  }
  return pending;
}

/** كل المفاتيح الموجودة تحت بادئات النسخ */
async function listExistingKeys(): Promise<Set<string>> {
  const lists = await Promise.all(VARIANT_PREFIXES.map((p) => getStorage().list("public", p)));
  return new Set(lists.flat());
}

export type FillOptions = {
  /** بيحسب الناقص وما بيكتب شي */
  dryRun?: boolean;
  budgetMs?: number;
  concurrency?: number;
  /** ساعة قابلة للتبديل بالاختبارات */
  now?: () => number;
  /** مصدر المفاتيح (الافتراضي الداتابيز) — الاختبارات بتمرّر قائمة بدون DB */
  sourceKeys?: () => Promise<string[]>;
};

/**
 * بيعمل النسخ الناقصة لحد ما تخلص أو يخلص الوقت. ما بيرمي إلا إذا ما قدر يبلّش
 * (قراءة الداتابيز أو قائمة الـ bucket فشلت). فشل صورة وحدة بينعدّ وبينسجل، والباقي بيكمّل.
 */
export async function fillMissingVariants(opts: FillOptions = {}): Promise<VariantFillSummary> {
  const now = opts.now ?? Date.now;
  const budgetMs = opts.budgetMs ?? VARIANT_FILL_BUDGET_MS;
  const concurrency = Math.max(1, opts.concurrency ?? VARIANT_FILL_CONCURRENCY);
  const deadline = now() + budgetMs;

  const [keys, existing] = await Promise.all([
    (opts.sourceKeys ?? listVariantSourceKeys)(),
    listExistingKeys(),
  ]);
  const pending = planMissingVariants(keys, existing);

  const summary: VariantFillSummary = {
    dryRun: opts.dryRun ?? false,
    originals: keys.length,
    complete: keys.length - pending.length,
    pending: pending.length,
    missingVariants: pending.reduce((n, p) => n + p.missing.length, 0),
    processed: 0,
    written: 0,
    copied: 0,
    failed: 0,
    missingOriginal: 0,
    remaining: false,
  };
  if (summary.dryRun) {
    summary.remaining = pending.length > 0;
    return summary;
  }

  const fillOne = async ({ key, missing }: PendingImage) => {
    try {
      const source = await getStorage().get("public", key);
      if (!source) {
        summary.missingOriginal++;
        console.error("image variants: original missing", { key });
        return;
      }
      const res = await generateVariants(key, source, { widths: missing });
      summary.written += res.written.length;
      summary.copied += res.copied.length;
      summary.failed += res.failed.length;
    } catch (err) {
      // generateVariants ما بيرمي، فهون بس قراءة الأصلية من R2
      console.error("image variants failed", { key, err });
      summary.failed += missing.length;
    }
  };

  // مجموعة workers صغيرة: كل واحد بياخد الصورة الجاية لحد ما تخلص القائمة أو الوقت
  let next = 0;
  const worker = async () => {
    while (next < pending.length && now() < deadline) {
      const item = pending[next++];
      await fillOne(item);
      summary.processed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));

  summary.remaining = summary.processed < pending.length;
  return summary;
}
