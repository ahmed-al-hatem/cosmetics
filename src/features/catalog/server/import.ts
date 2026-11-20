import "server-only";
import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, type Executor, type Tx } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productTranslations,
  productVariants,
  products,
  stockBatches,
} from "@/db/schema";
import { applyStockMovement, lockVariants } from "@/features/inventory/server/movements";
import { isZip, readFirstSheet, writeSheet, type Cell } from "@/lib/spreadsheet";
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS,
  IMPORT_TEMPLATE_EXAMPLE,
  buildImportPlan,
  isBlankRow,
  matchImportHeaders,
  parseImportRow,
  type ImportLookups,
  type ImportPlan,
  type ImportProblem,
  type ImportRow,
  type PlannedProduct,
} from "../import";
import { ImportError } from "../errors";
import { freeSlug } from "./product-write";
import { reindexSearchText } from "./search";

/**
 * استيراد المنتجات من Excel (القواعد بـ `features/catalog/import.ts`). الصلاحية بالـ action
 * (`import-actions.ts`). الفحص والاستيراد بيقروا نفس الملف ونفس الخطة: الاستيراد بيعيد بناء الخطة
 * جوا الـ transaction ببيانات طازة، وإذا ما طابقت اللي شافه الأدمن (`planHash`) ← `IMPORT_CHANGED`
 * وما بينكتب شي.
 */

export const IMPORT_STOCK_NOTE = "استيراد Excel — المخزون الأولي";

export type ImportFile = { header: Cell[]; rows: ImportRow[] };

/** الملف ← العناوين + الصفوف (مع مشاكل كل صف لحاله). أخطاء الملف كله ← `ImportError` */
export async function readImportFile(file: File): Promise<ImportFile> {
  if (file.size === 0) throw new ImportError("IMPORT_FILE_EMPTY");
  if (file.size > IMPORT_MAX_BYTES) throw new ImportError("IMPORT_FILE_TOO_LARGE");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isZip(bytes)) throw new ImportError("IMPORT_FILE_INVALID");

  const sheet = await readFirstSheet(bytes, IMPORT_MAX_ROWS);
  if (!sheet) throw new ImportError("IMPORT_FILE_INVALID");
  if (sheet.total - 1 > IMPORT_MAX_ROWS) {
    throw new ImportError("IMPORT_TOO_MANY_ROWS", { max: IMPORT_MAX_ROWS });
  }
  const [header = [], ...data] = sheet.rows;
  const { columns, missing } = matchImportHeaders(header);
  if (missing.length) {
    throw new ImportError("IMPORT_MISSING_COLUMNS", {
      columns: missing.map((k) => IMPORT_COLUMNS.find((c) => c.key === k)!.header),
    });
  }
  const rows = data.flatMap((cells, i) =>
    isBlankRow(cells) ? [] : [parseImportRow(i + 2, cells, columns)],
  );
  if (rows.length === 0) throw new ImportError("IMPORT_NO_ROWS");
  return { header, rows };
}

/** التصنيفات الفعّالة، الماركات، وأحجام المنتجات اللي إلها رمز بالملف */
async function loadLookups(executor: Executor, rows: ImportRow[]): Promise<ImportLookups> {
  const skus = [...new Set(rows.map((r) => r.sku.toLowerCase()).filter(Boolean))];
  const [categoryRows, brandRows, variantRows] = await Promise.all([
    executor
      .select({ id: categories.id, parentId: categories.parentId, name: categoryTranslations.name })
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, "ar"),
        ),
      )
      .where(eq(categories.isActive, true)),
    executor.select({ id: brands.id, name: brands.name, nameAr: brands.nameAr }).from(brands),
    skus.length === 0
      ? Promise.resolve([])
      : executor
          .select({
            id: productVariants.id,
            productId: productVariants.productId,
            sku: productVariants.sku,
            label: sql<string | null>`${productVariants.optionLabel} ->> 'ar'`,
            isActive: productVariants.isActive,
          })
          .from(productVariants)
          .where(
            inArray(
              productVariants.productId,
              executor
                .select({ id: productVariants.productId })
                .from(productVariants)
                .where(inArray(sql`lower(${productVariants.sku})`, skus)),
            ),
          ),
  ]);
  return { categories: categoryRows, brands: brandRows, variants: variantRows };
}

/** بصمة الخطة — الاستيراد بيتأكد إنه بيكتب نفس اللي انعرض بالفحص */
export function hashImportPlan(plan: ImportPlan): string {
  return createHash("sha256").update(JSON.stringify(plan.products)).digest("hex").slice(0, 32);
}

export async function checkImport(file: ImportFile): Promise<{ plan: ImportPlan; hash: string }> {
  const plan = buildImportPlan(file.rows, await loadLookups(db, file.rows));
  return { plan, hash: hashImportPlan(plan) };
}

export type ImportResult = {
  summary: ImportPlan["summary"];
  readyRows: number;
  productIds: number[];
  /** منتج موجود تعدّل (ممكن منشور) ← صفحات المتجر بدها تتجدّد */
  touchedExisting: boolean;
};

const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
};

/** الاستيراد — transaction واحدة: يا كل الصفوف الجاهزة يا ولا شي */
export async function runImport(
  adminId: string,
  file: ImportFile,
  expectedHash: string,
): Promise<ImportResult> {
  try {
    return await db.transaction(async (tx) => {
      const lookups = await loadLookups(tx, file.rows);
      const plan = buildImportPlan(file.rows, lookups);
      if (hashImportPlan(plan) !== expectedHash) throw new ImportError("IMPORT_CHANGED");
      if (plan.products.length === 0) throw new ImportError("IMPORT_NOTHING");

      // الأحجام الموجودة: قفل بترتيب id (متل الطلبات) قبل أي تعديل
      await lockVariants(
        tx,
        plan.products.flatMap((p) => p.variants.flatMap((v) => v.variantId ?? [])),
      );
      const sortStart = new Map<number, number>();
      for (const v of lookups.variants) {
        sortStart.set(v.productId, (sortStart.get(v.productId) ?? 0) + 1);
      }

      const productIds: number[] = [];
      for (const product of plan.products) {
        productIds.push(
          await writeProduct(tx, adminId, product, sortStart.get(product.productId ?? 0) ?? 0),
        );
      }
      await reindexSearchText(tx, { productIds });

      return {
        summary: plan.summary,
        readyRows: plan.readyRows,
        productIds,
        touchedExisting: plan.products.some((p) => p.productId !== null),
      };
    });
  } catch (e) {
    // رمز انضاف من مكان تاني بين القراءة والكتابة
    if (isUniqueViolation(e)) throw new ImportError("IMPORT_CHANGED");
    throw e;
  }
}

async function writeProduct(
  tx: Tx,
  adminId: string,
  p: PlannedProduct,
  sortStart: number,
): Promise<number> {
  let id: number;
  if (p.productId === null) {
    const [created] = await tx
      .insert(products)
      .values({
        categoryId: p.categoryId,
        brandId: p.brandId,
        status: "draft",
        hasVariants: p.hasVariants,
      })
      .returning({ id: products.id });
    id = created.id;
    await tx.insert(productTranslations).values({
      productId: id,
      locale: "ar",
      name: p.name,
      slug: await freeSlug(tx, p.name, null),
      description: p.description,
    });
  } else {
    id = p.productId;
    const [before] = await tx
      .select({
        status: products.status,
        slug: productTranslations.slug,
        name: productTranslations.name,
      })
      .from(products)
      .leftJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "ar")),
      )
      .where(eq(products.id, id))
      .for("update", { of: products });
    await tx
      .update(products)
      .set({
        categoryId: p.categoryId,
        hasVariants: p.hasVariants,
        ...(p.brandId === null ? {} : { brandId: p.brandId }),
      })
      .where(eq(products.id, id));
    // نفس قاعدة الفورم: الـ slug بيتبع الاسم وهو مسودة بس
    const keepSlug = before.slug && (before.status !== "draft" || before.name === p.name);
    const translation = {
      name: p.name,
      slug: keepSlug ? before.slug! : await freeSlug(tx, p.name, id),
      ...(p.description === null ? {} : { description: p.description }),
    };
    await tx
      .insert(productTranslations)
      .values({ productId: id, locale: "ar", ...translation })
      .onConflictDoUpdate({
        target: [productTranslations.productId, productTranslations.locale],
        set: translation,
      });
    // افتراضي واحد بالمنتج (unique index) — منشيله عن الكل قبل ما نحدّد
    await tx
      .update(productVariants)
      .set({ isDefault: false })
      .where(eq(productVariants.productId, id));
  }

  for (const [i, v] of p.variants.entries()) {
    const values = {
      isDefault: !p.hasVariants,
      optionLabel: v.label === null ? null : { ar: v.label },
      priceUsdCents: v.price,
      compareAtPriceUsdCents: v.compareAt,
      isActive: true,
      ...(v.barcode === null ? {} : { barcode: v.barcode }),
    };
    if (v.variantId !== null) {
      await tx.update(productVariants).set(values).where(eq(productVariants.id, v.variantId));
      continue;
    }
    const [created] = await tx
      .insert(productVariants)
      .values({ productId: id, sku: v.sku, sortOrder: sortStart + i, ...values })
      .returning({ id: productVariants.id });
    if (v.stock === 0) continue;

    let batchId: number | null = null;
    if (v.expiry) {
      const [batch] = await tx
        .insert(stockBatches)
        .values({
          variantId: created.id,
          quantity: v.stock,
          expiryDate: v.expiry,
          createdBy: adminId,
        })
        .returning({ id: stockBatches.id });
      batchId = batch.id;
    }
    await applyStockMovement(tx, {
      variantId: created.id,
      type: "restock",
      onHandDelta: v.stock,
      batchId,
      note: IMPORT_STOCK_NOTE,
      createdBy: adminId,
    });
  }
  return id;
}

/* ───────────────────────── الملفات ───────────────────────── */

/** القالب: العناوين + صف مثال */
export function importTemplateFile(): Promise<Uint8Array> {
  return writeSheet({
    sheetName: "products",
    columns: IMPORT_COLUMNS.map((c) => ({ header: c.header, width: c.key === "name" ? 32 : 18 })),
    rows: [IMPORT_COLUMNS.map((c) => IMPORT_TEMPLATE_EXAMPLE[c.key])],
  });
}

const cellText = (cell: Cell | undefined): string | number | null =>
  cell instanceof Date ? cell.toISOString().slice(0, 10) : (cell ?? null);

/**
 * ملف الأخطاء: نفس أعمدة الملف الأصلي (الأدمن بيصحّح وبيرفعه من جديد) + عمود «المشكلة» بالآخر.
 * `describe` بيحوّل المشكلة لنص (من ar.json بالـ action).
 */
export function importErrorFile(
  file: ImportFile,
  plan: ImportPlan,
  describe: (problem: ImportProblem) => string,
  problemHeader: string,
): Promise<Uint8Array> {
  const width = Math.max(file.header.length, ...file.rows.map((r) => r.cells.length));
  const byRow = new Map(file.rows.map((r) => [r.row, r]));
  const pad = (cells: Cell[]) =>
    Array.from({ length: width }, (_, i) => cellText(cells[i])) as (string | number | null)[];
  return writeSheet({
    sheetName: "errors",
    columns: [
      ...pad(file.header).map((h) => ({ header: h === null ? "" : String(h) })),
      { header: problemHeader, width: 48 },
    ],
    rows: plan.errors.map((e) => [
      ...pad(byRow.get(e.row)!.cells),
      e.problems.map(describe).join("؛ "),
    ]),
    highlight: [width],
  });
}
