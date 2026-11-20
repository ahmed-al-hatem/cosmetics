import { normalizeArabic } from "@/utils/arabic";
import { parseUsdCents } from "@/utils/money";
import { PRODUCT_MAX_STOCK, PRODUCT_MAX_VARIANTS, parseExpiryMonth } from "./admin";

/**
 * استيراد المنتجات من Excel (`/admin/products/import`، جلسة 8.7) — منطق نقي: أعمدة القالب، قراءة
 * الصف، وخطة الاستيراد. السيرفر (`server/import.ts`) بيقرا الملف وبيجيب التصنيفات والماركات والأحجام
 * الموجودة، وبينفّذ الخطة بـ transaction واحدة.
 *
 * القواعد:
 * - صف = حجم واحد. **الرمز (SKU) هو المفتاح**: رمز موجود بالمتجر ← تعديل حجمه ومنتجه، رمز جديد ← حجم
 *   جديد. فاستيراد نفس الملف مرتين ما بيكرّر شي.
 * - صفوف رموزها الجديدة وبنفس اسم المنتج ← منتج واحد بأحجام (أو حجم جديد لمنتج موجود بالملف).
 * - الكمية وتاريخ الانتهاء للأحجام الجديدة بس (المخزون الأولي، `applyStockMovement`). حجم موجود
 *   مخزونه ما بيتغيّر من الملف — التعديل من صفحة المخزون (ملف قديم ما بيرجّع كمية انباعت).
 * - منتج جديد بينعمل **مسودة**: النشر بده صورة، والصور من صفحة المنتج.
 * - خانة اختيارية فاضية بمنتج موجود (الماركة، الوصف، الباركود) ما بتمسح القيمة. السعر قبل الخصم
 *   فاضي = ما في خصم.
 * - صف فيه مشكلة ← منتجه كله ما بينستورد (ما في نص منتج)، وكل صفوفه بملف الأخطاء.
 */

export const IMPORT_MAX_ROWS = 2000;
/** متل باقي الرفع (حد Vercel ~4.5MB) */
export const IMPORT_MAX_BYTES = 4 * 1024 * 1024;

/**
 * أعمدة القالب بالترتيب. `header` = العنوان بالقالب (محتوى ملف، مش نص واجهة)، `aliases` = عناوين
 * تانية منقبلها (بعد التطبيع). الترتيب بالملف ما بيفرق — منطابق بالعنوان.
 */
export const IMPORT_COLUMNS = [
  { key: "sku", header: "الرمز (SKU)", aliases: ["الرمز", "sku", "رمز المنتج"], required: true },
  { key: "name", header: "اسم المنتج", aliases: ["الاسم", "المنتج", "name"], required: true },
  { key: "size", header: "الحجم", aliases: ["size", "الحجم او اللون"], required: false },
  { key: "category", header: "التصنيف", aliases: ["category"], required: true },
  { key: "subcategory", header: "التصنيف الفرعي", aliases: ["subcategory"], required: false },
  { key: "brand", header: "الماركة", aliases: ["brand"], required: false },
  {
    key: "price",
    header: "السعر $",
    aliases: ["السعر", "price", "السعر بالدولار"],
    required: true,
  },
  {
    key: "compareAt",
    header: "السعر قبل الخصم $",
    aliases: ["السعر قبل الخصم", "compare at"],
    required: false,
  },
  { key: "stock", header: "الكمية", aliases: ["stock", "المخزون"], required: false },
  {
    key: "expiry",
    header: "تاريخ الانتهاء (MM/YYYY)",
    aliases: ["تاريخ الانتهاء", "الانتهاء", "expiry"],
    required: false,
  },
  { key: "barcode", header: "الباركود", aliases: ["barcode"], required: false },
  { key: "description", header: "الوصف", aliases: ["description"], required: false },
] as const;

export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];

/** صف مثال بالقالب (بيبيّن الصيغة) */
export const IMPORT_TEMPLATE_EXAMPLE: Record<ImportColumnKey, string | number> = {
  sku: "SRM-VC-30",
  name: "سيروم فيتامين سي",
  size: "30 مل",
  category: "عناية بالبشرة",
  subcategory: "سيروم",
  brand: "",
  price: 18.5,
  compareAt: "",
  stock: 12,
  expiry: "05/2027",
  barcode: "",
  description: "",
};

/** خلية بعد قراءة الملف (متل `Cell` بـ `lib/spreadsheet`) */
export type ImportCell = string | number | Date | null;

const headerKey = (text: string) => normalizeArabic(text).replace(/[\s()$_:.-]+/g, "");

/** صف العناوين ← رقم عمود كل حقل. `missing` = أعمدة إلزامية مش موجودة */
export function matchImportHeaders(header: ImportCell[]): {
  columns: Partial<Record<ImportColumnKey, number>>;
  missing: ImportColumnKey[];
} {
  const lookup = new Map<string, ImportColumnKey>();
  for (const col of IMPORT_COLUMNS) {
    for (const name of [col.header, col.key, ...col.aliases]) lookup.set(headerKey(name), col.key);
  }
  const columns: Partial<Record<ImportColumnKey, number>> = {};
  header.forEach((cell, index) => {
    if (cell === null || cell instanceof Date) return;
    const key = lookup.get(headerKey(String(cell)));
    if (key && columns[key] === undefined) columns[key] = index;
  });
  const missing = IMPORT_COLUMNS.filter((c) => c.required && columns[c.key] === undefined).map(
    (c) => c.key,
  );
  return { columns, missing };
}

/* ───────────────────────── المشاكل ───────────────────────── */

/** كل كود إله `admin.import.problems.<code>` بـ ar.json (نص للواجهة وملف الأخطاء) */
export const IMPORT_PROBLEMS = [
  "sku_missing",
  "sku_invalid",
  "sku_duplicate",
  "name_missing",
  "name_too_long",
  "size_too_long",
  "size_required",
  "size_duplicate",
  "size_missing_in_store",
  "category_missing",
  "category_not_found",
  "subcategory_required",
  "subcategory_not_found",
  "brand_not_found",
  "price_missing",
  "price_invalid",
  "compare_invalid",
  "compare_not_higher",
  "stock_invalid",
  "expiry_invalid",
  "expiry_needs_stock",
  "barcode_invalid",
  "description_too_long",
  "too_many_sizes",
  "group_mismatch",
  "group_error",
] as const;
export type ImportProblemCode = (typeof IMPORT_PROBLEMS)[number];

export type ImportProblem = {
  code: ImportProblemCode;
  values?: Record<string, string | number>;
};

/* ───────────────────────── قراءة الصف ───────────────────────── */

export type ImportRow = {
  /** رقم الصف بالملف (العناوين = 1) */
  row: number;
  /** الخلايا الأصلية — لملف الأخطاء */
  cells: ImportCell[];
  sku: string;
  name: string;
  size: string;
  category: string;
  subcategory: string;
  brand: string;
  price: number | null;
  compareAt: number | null;
  stock: number;
  expiry: string | null;
  barcode: string;
  description: string;
  problems: ImportProblem[];
};

const SKU_RE = /^[\p{L}\p{N}._\-/]{1,64}$/u;
const BARCODE_RE = /^[0-9A-Za-z-]{1,32}$/;

function text(cell: ImportCell | undefined): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).replace(/\s+/g, " ").trim();
}

/** سعر بالدولار ← سنت بدون حساب float: الرقم بيتحوّل لنص («18.5») وبعدها `parseUsdCents` */
function cents(cell: ImportCell | undefined): number | null | "invalid" {
  const raw = text(cell).replace(/^\$\s*|\s*\$$/g, "");
  if (raw === "") return null;
  const value = parseUsdCents(raw);
  return value === null || value <= 0 ? "invalid" : value;
}

/** خلية تاريخ بالـ Excel (منتصف الليل UTC) ← `MM/YYYY` */
function expiryText(cell: ImportCell | undefined): string {
  if (cell instanceof Date) {
    return `${cell.getUTCMonth() + 1}/${cell.getUTCFullYear()}`;
  }
  return text(cell);
}

/** صف من الملف ← قيم + مشاكل الصف لحاله (بدون الـ DB) */
export function parseImportRow(
  row: number,
  cells: ImportCell[],
  columns: Partial<Record<ImportColumnKey, number>>,
): ImportRow {
  const at = (key: ImportColumnKey) => {
    const index = columns[key];
    return index === undefined ? null : (cells[index] ?? null);
  };
  const problems: ImportProblem[] = [];

  const sku = text(at("sku"));
  if (!sku) problems.push({ code: "sku_missing" });
  else if (!SKU_RE.test(sku)) problems.push({ code: "sku_invalid", values: { value: sku } });

  const name = text(at("name"));
  if (name.length < 3) problems.push({ code: "name_missing" });
  else if (name.length > 120) problems.push({ code: "name_too_long" });

  const size = text(at("size"));
  if (size.length > 40) problems.push({ code: "size_too_long" });

  const category = text(at("category"));
  if (!category) problems.push({ code: "category_missing" });

  const price = cents(at("price"));
  if (price === null) problems.push({ code: "price_missing" });
  else if (price === "invalid") {
    problems.push({ code: "price_invalid", values: { value: text(at("price")) } });
  }

  const compareAt = cents(at("compareAt"));
  if (compareAt === "invalid") {
    problems.push({ code: "compare_invalid", values: { value: text(at("compareAt")) } });
  } else if (compareAt !== null && typeof price === "number" && compareAt <= price) {
    problems.push({ code: "compare_not_higher" });
  }

  const stockText = text(at("stock"));
  const stock = stockText === "" ? 0 : /^\d+$/.test(stockText) ? Number(stockText) : NaN;
  if (!Number.isInteger(stock) || stock > PRODUCT_MAX_STOCK) {
    problems.push({ code: "stock_invalid", values: { value: stockText } });
  }

  const expiryRaw = expiryText(at("expiry"));
  const expiry = expiryRaw === "" ? null : parseExpiryMonth(expiryRaw);
  if (expiryRaw !== "" && expiry === null) {
    problems.push({ code: "expiry_invalid", values: { value: expiryRaw } });
  }

  const barcode = text(at("barcode"));
  if (barcode && !BARCODE_RE.test(barcode)) {
    problems.push({ code: "barcode_invalid", values: { value: barcode } });
  }

  const descriptionCell = at("description");
  const description =
    typeof descriptionCell === "string" ? descriptionCell.trim() : text(descriptionCell);
  if (description.length > 5000) problems.push({ code: "description_too_long" });

  return {
    row,
    cells,
    sku,
    name,
    size,
    category,
    subcategory: text(at("subcategory")),
    brand: text(at("brand")),
    price: typeof price === "number" ? price : null,
    compareAt: typeof compareAt === "number" ? compareAt : null,
    stock: Number.isInteger(stock) ? stock : 0,
    expiry,
    barcode,
    description,
    problems,
  };
}

/** صف فاضي بالكامل (منتجاهله، ما بينعدّ خطأ) */
export const isBlankRow = (cells: ImportCell[]) => cells.every((c) => text(c) === "");

/* ───────────────────────── الخطة ───────────────────────── */

export type ImportLookups = {
  /** التصنيفات الفعّالة (الاسم العربي) */
  categories: { id: number; parentId: number | null; name: string }[];
  brands: { id: number; name: string; nameAr: string | null }[];
  /** كل أحجام المنتجات اللي إلها رمز بالملف (فعّالة ولا) */
  variants: {
    id: number;
    productId: number;
    sku: string | null;
    label: string | null;
    isActive: boolean;
  }[];
};

export type PlannedVariant = {
  /** null = حجم جديد */
  variantId: number | null;
  sku: string;
  /** null = بدون اسم حجم (منتج بحجم واحد) */
  label: string | null;
  price: number;
  compareAt: number | null;
  /** null = خلّي القيمة الموجودة */
  barcode: string | null;
  /** المخزون الأولي (حجم جديد بس) */
  stock: number;
  expiry: string | null;
};

export type PlannedProduct = {
  /** null = منتج جديد (مسودة) */
  productId: number | null;
  name: string;
  categoryId: number;
  /** null بمنتج موجود = خلّي الماركة */
  brandId: number | null;
  /** null بمنتج موجود = خلّي الوصف */
  description: string | null;
  hasVariants: boolean;
  variants: PlannedVariant[];
  rows: number[];
};

export type ImportRowError = { row: number; product: string; problems: ImportProblem[] };

export type ImportPlan = {
  products: PlannedProduct[];
  errors: ImportRowError[];
  /** صفوف جاهزة (أحجام بتنستورد) */
  readyRows: number;
  summary: { newProducts: number; updatedProducts: number; newSizes: number; updatedSizes: number };
};

const key = (s: string) => normalizeArabic(s);

/**
 * الصفوف (بعد `parseImportRow`) + بيانات المتجر ← الخطة: المنتجات الجاهزة والصفوف اللي فيها أخطاء.
 * نقي — نفس الدالة بتنستدعى بالفحص وجوا الـ transaction (بيانات طازة) قبل الكتابة.
 */
export function buildImportPlan(rows: ImportRow[], lookups: ImportLookups): ImportPlan {
  const problems = new Map(rows.map((r) => [r.row, [...r.problems]]));
  const add = (row: number, p: ImportProblem) => problems.get(row)!.push(p);

  /* الرمز مكرّر بالملف */
  const bySku = new Map<string, number[]>();
  for (const r of rows) {
    if (!r.sku) continue;
    const k = r.sku.toLowerCase();
    bySku.set(k, [...(bySku.get(k) ?? []), r.row]);
  }
  for (const list of bySku.values()) {
    if (list.length < 2) continue;
    for (const row of list) {
      add(row, {
        code: "sku_duplicate",
        values: { rows: list.filter((r) => r !== row).join("، ") },
      });
    }
  }

  /* التصنيف والماركة */
  const topLevel = new Map<string, { id: number }>();
  const children = new Map<number, Map<string, number>>();
  for (const c of lookups.categories) {
    if (c.parentId === null) topLevel.set(key(c.name), { id: c.id });
  }
  for (const c of lookups.categories) {
    if (c.parentId === null) continue;
    const map = children.get(c.parentId) ?? new Map<string, number>();
    map.set(key(c.name), c.id);
    children.set(c.parentId, map);
  }
  const brandByName = new Map<string, number>();
  for (const b of lookups.brands) {
    brandByName.set(key(b.name), b.id);
    if (b.nameAr) brandByName.set(key(b.nameAr), b.id);
  }

  const categoryOf = new Map<number, number>();
  const brandOf = new Map<number, number | null>();
  for (const r of rows) {
    if (r.category) {
      const parent = topLevel.get(key(r.category));
      const subs = parent ? children.get(parent.id) : undefined;
      if (!parent) {
        add(r.row, { code: "category_not_found", values: { name: r.category } });
      } else if (subs && subs.size > 0) {
        const sub = r.subcategory ? subs.get(key(r.subcategory)) : undefined;
        if (!r.subcategory) {
          add(r.row, { code: "subcategory_required", values: { name: r.category } });
        } else if (sub === undefined) {
          add(r.row, {
            code: "subcategory_not_found",
            values: { name: r.subcategory, parent: r.category },
          });
        } else categoryOf.set(r.row, sub);
      } else if (r.subcategory) {
        add(r.row, {
          code: "subcategory_not_found",
          values: { name: r.subcategory, parent: r.category },
        });
      } else categoryOf.set(r.row, parent.id);
    }
    if (r.brand) {
      const id = brandByName.get(key(r.brand));
      if (id === undefined) add(r.row, { code: "brand_not_found", values: { name: r.brand } });
      brandOf.set(r.row, id ?? null);
    } else brandOf.set(r.row, null);
  }

  /* التجميع: رمز موجود ← منتجه؛ رمز جديد ← بالاسم */
  const variantBySku = new Map(
    lookups.variants.filter((v) => v.sku).map((v) => [v.sku!.toLowerCase(), v]),
  );
  const groups = new Map<string, { productId: number | null; rows: ImportRow[] }>();
  const groupByName = new Map<string, string>();
  const existingRows = rows.filter((r) => r.sku && variantBySku.has(r.sku.toLowerCase()));
  const newRows = rows.filter((r) => !existingRows.includes(r));
  for (const r of existingRows) {
    const productId = variantBySku.get(r.sku.toLowerCase())!.productId;
    const g = `p:${productId}`;
    if (!groups.has(g)) groups.set(g, { productId, rows: [] });
    groups.get(g)!.rows.push(r);
    if (r.name && !groupByName.has(key(r.name))) groupByName.set(key(r.name), g);
  }
  for (const r of newRows) {
    const nameKey = key(r.name || `#${r.row}`);
    let g = groupByName.get(nameKey);
    if (!g) {
      g = `n:${nameKey}`;
      groupByName.set(nameKey, g);
      groups.set(g, { productId: null, rows: [] });
    }
    groups.get(g)!.rows.push(r);
  }

  /* كل منتج */
  const products: PlannedProduct[] = [];
  const summary = { newProducts: 0, updatedProducts: 0, newSizes: 0, updatedSizes: 0 };
  for (const { productId, rows: groupRows } of groups.values()) {
    const first = groupRows[0];
    const firstDescription = groupRows.find((r) => r.description)?.description ?? "";
    for (const r of groupRows.slice(1)) {
      const differs =
        key(r.name) !== key(first.name) ||
        categoryOf.get(r.row) !== categoryOf.get(first.row) ||
        brandOf.get(r.row) !== brandOf.get(first.row) ||
        (r.description !== "" && r.description !== firstDescription);
      if (differs) add(r.row, { code: "group_mismatch", values: { row: first.row } });
    }

    // الأحجام بعد الاستيراد: الموجودة الفعّالة اللي مش بالملف + صفوف الملف
    const inFile = new Set(groupRows.map((r) => r.sku.toLowerCase()));
    const untouched =
      productId === null
        ? []
        : lookups.variants.filter(
            (v) =>
              v.productId === productId && v.isActive && !inFile.has((v.sku ?? "").toLowerCase()),
          );
    const total = untouched.length + groupRows.length;
    if (total > PRODUCT_MAX_VARIANTS) {
      add(first.row, { code: "too_many_sizes", values: { max: PRODUCT_MAX_VARIANTS } });
    }
    if (total > 1) {
      for (const r of groupRows) if (!r.size) add(r.row, { code: "size_required" });
      for (const v of untouched) {
        if (!v.label)
          add(first.row, { code: "size_missing_in_store", values: { sku: v.sku ?? "" } });
      }
    }
    const labels = new Map<string, number>();
    for (const v of untouched) if (v.label) labels.set(key(v.label), 0);
    for (const r of groupRows) {
      if (!r.size) continue;
      if (labels.has(key(r.size))) add(r.row, { code: "size_duplicate", values: { size: r.size } });
      else labels.set(key(r.size), r.row);
    }
    for (const r of groupRows) {
      const isNew = !variantBySku.has(r.sku.toLowerCase());
      if (isNew && r.expiry && r.stock === 0) add(r.row, { code: "expiry_needs_stock" });
    }

    const failed = groupRows.some((r) => problems.get(r.row)!.length > 0);
    if (failed) {
      for (const r of groupRows) {
        if (problems.get(r.row)!.length === 0) add(r.row, { code: "group_error" });
      }
      continue;
    }

    const hasVariants = total > 1 || groupRows.some((r) => r.size !== "");
    const variants = groupRows.map((r): PlannedVariant => {
      const existing = variantBySku.get(r.sku.toLowerCase());
      if (existing) summary.updatedSizes++;
      else summary.newSizes++;
      return {
        variantId: existing?.id ?? null,
        sku: r.sku,
        label: r.size || null,
        price: r.price!,
        compareAt: r.compareAt,
        barcode: r.barcode || null,
        stock: existing ? 0 : r.stock,
        expiry: existing ? null : r.expiry,
      };
    });
    if (productId === null) summary.newProducts++;
    else summary.updatedProducts++;
    products.push({
      productId,
      name: first.name,
      categoryId: categoryOf.get(first.row)!,
      brandId: brandOf.get(first.row) ?? null,
      description: firstDescription || null,
      hasVariants,
      variants,
      rows: groupRows.map((r) => r.row),
    });
  }

  const errors: ImportRowError[] = rows
    .filter((r) => problems.get(r.row)!.length > 0)
    .map((r) => ({ row: r.row, product: r.name || r.sku, problems: problems.get(r.row)! }));

  return {
    products,
    errors,
    readyRows: products.reduce((n, p) => n + p.variants.length, 0),
    summary,
  };
}
