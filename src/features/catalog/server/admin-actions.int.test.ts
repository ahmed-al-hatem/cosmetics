import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/db";
import {
  categories,
  categoryTranslations,
  productImages,
  productTranslations,
  productVariants,
  products,
  stockBatches,
  stockMovements,
  users,
} from "@/db/schema";
import { applyStockMovement } from "@/features/inventory/server/movements";
import type { ProductFormInput } from "@/features/catalog/schemas";
import { createTestUser } from "@/test/fixtures";

/**
 * أكشنات المنتجات باللوحة: الجلسة وهمية، والكتابة حقيقية على Neon branch الـ test. R2 بذاكرة
 * (الصور)، والـ revalidate مراقَب. `getProduct` (قراءة المتجر) بدون كاش — منتج منشور بيبيّن فوراً.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
const stored = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
// `after()` برا request ← منجمّع شغل الخلفية (نسخ الصور، الحذف من R2) ومنستناه بـ flushAfter()
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({
  after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)),
}));
const flushAfter = async () => {
  await Promise.all(pending.splice(0));
};
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/i18n/revalidate", () => ({
  revalidateLocalePath: vi.fn(),
  revalidateAllPages: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));
vi.mock("@/lib/storage", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
  getStorage: () => ({
    put: async (_b: string, key: string, body: Uint8Array) => void stored.set(key, body),
    delete: async (_b: string, key: string) => void stored.delete(key),
  }),
}));

const { updateTag } = await import("next/cache");
const { revalidateLocalePath } = await import("@/i18n/revalidate");
const {
  saveProductAction,
  setProductFeaturedAction,
  setProductStatusAction,
  uploadProductImageAction,
} = await import("./admin-actions");
const { getProduct } = await import("./queries");
const { listAdminProducts, loadAdminProductForm } = await import("./admin-products");

const suffix = randomUUID().slice(0, 8);
let admin: string;
let bannedAdmin: string;
let customer: string;
/** مستوى أول إله أبناء، ابنه، ومستوى أول بدون أبناء */
let parentId: number;
let childId: number;
let leafRootId: number;
const createdProducts: number[] = [];

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

async function category(parent: number | null, name: string) {
  const [c] = await db
    .insert(categories)
    .values({ parentId: parent })
    .returning({ id: categories.id });
  await db
    .insert(categoryTranslations)
    .values({ categoryId: c.id, locale: "ar", name, slug: `${name}-${suffix}` });
  return c.id;
}

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
  parentId = await category(null, "أب");
  childId = await category(parentId, "ابن");
  leafRootId = await category(null, "مفرد");
});

afterAll(async () => {
  if (createdProducts.length) {
    const variantIds = (
      await db
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(inArray(productVariants.productId, createdProducts))
    ).map((v) => v.id);
    if (variantIds.length) {
      await db.delete(stockMovements).where(inArray(stockMovements.variantId, variantIds));
    }
    // cascade: الترجمات، المتغيرات (والدفعات)، الصور
    await db.delete(products).where(inArray(products.id, createdProducts));
  }
  // الابن قبل الأب (restrict)
  await db.delete(categories).where(eq(categories.id, childId));
  await db.delete(categories).where(inArray(categories.id, [parentId, leafRootId]));
  await db.delete(users).where(inArray(users.id, [admin, bannedAdmin, customer]));
});

beforeEach(() => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidateLocalePath).mockClear();
});
afterEach(flushAfter);

const image = () => ({
  storageKey: `products/new/${randomUUID()}.webp`,
  width: 800,
  height: 800,
});

function input(overrides: Partial<ProductFormInput> = {}): ProductFormInput {
  return {
    intent: "draft",
    name: `سيروم اختبار ${suffix}`,
    categoryId: childId,
    brandId: null,
    hasVariants: false,
    variants: [{ label: "", price: "9.60", compareAt: "11", stock: "24" }],
    description: "",
    usage: "",
    ingredients: "",
    warnings: "",
    lowStockThreshold: "",
    expiry: "",
    desi: "",
    isFeatured: false,
    images: [],
    ...overrides,
  };
}

async function save(raw: ProductFormInput) {
  const result = await saveProductAction(raw);
  if (result.ok && !createdProducts.includes(result.data.id)) createdProducts.push(result.data.id);
  return result;
}

const movementsOf = (productId: number) =>
  db
    .select({
      type: stockMovements.type,
      onHandDelta: stockMovements.onHandDelta,
      createdBy: stockMovements.createdBy,
      note: stockMovements.note,
      batchId: stockMovements.batchId,
    })
    .from(stockMovements)
    .innerJoin(productVariants, eq(productVariants.id, stockMovements.variantId))
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(stockMovements.id));

const variantsOf = (productId: number) =>
  db
    .select()
    .from(productVariants)
    .where(eq(productVariants.productId, productId))
    .orderBy(asc(productVariants.id));

describe("الصلاحية", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما بينكتب شي", async (_, who, code) => {
    await loginAs(who());
    const name = `مرفوض ${randomUUID().slice(0, 6)}`;
    expect(await saveProductAction(input({ name }))).toMatchObject({ ok: false, code });
    expect(await setProductFeaturedAction({ productId: 1, featured: true })).toMatchObject({
      ok: false,
      code,
    });
    expect(await setProductStatusAction({ productId: 1, status: "archived" })).toMatchObject({
      ok: false,
      code,
    });
    const form = new FormData();
    form.set("file", new File([new Uint8Array([1])], "x.jpg"));
    expect(await uploadProductImageAction(form)).toMatchObject({ ok: false, code });
    const rows = await db
      .select({ id: productTranslations.productId })
      .from(productTranslations)
      .where(eq(productTranslations.name, name));
    expect(rows).toEqual([]);
  });
});

/** كل حفظ ~20 round trip لـ Neon (~4 ثواني محلياً) — اختبارات بأكتر من حفظ بتاخد مهلة أطول */
const SLOW = { timeout: 120_000 };

describe("إنشاء ونشر", SLOW, () => {
  let productId: number;
  let slug: string;

  it("مسودة: المنتج والترجمة والمخزون الأولي عبر حركة باسم الأدمن", async () => {
    await loginAs(admin);
    const result = await save(input());
    expect(result).toMatchObject({ ok: true, data: { status: "draft" } });
    if (!result.ok) return;
    productId = result.data.id;

    const [p] = await db.select().from(products).where(eq(products.id, productId));
    expect(p).toMatchObject({ status: "draft", categoryId: childId, hasVariants: false });
    const [tr] = await db
      .select()
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId));
    slug = tr.slug;
    expect(slug).toBe(`سيروم-اختبار-${suffix}`);
    expect(tr.searchText).toContain("سيروم");

    const [v] = await variantsOf(productId);
    expect(v).toMatchObject({
      isDefault: true,
      priceUsdCents: 960,
      compareAtPriceUsdCents: 1100,
      stockOnHand: 24,
      stockReserved: 0,
    });
    expect(await movementsOf(productId)).toEqual([
      expect.objectContaining({ type: "restock", onHandDelta: 24, createdBy: admin }),
    ]);
    // المسودة مش بالمتجر
    expect(await getProduct("ar", slug)).toBeNull();
    expect(updateTag).toHaveBeenCalledWith("catalog");
  });

  it("النشر بدون صورة ← خطأ على الصور، وما تغيّر شي", async () => {
    const result = await save(input({ id: productId, intent: "publish" }));
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { images: "invalid_images_required" },
    });
    const [p] = await db.select().from(products).where(eq(products.id, productId));
    expect(p.status).toBe("draft");
  });

  it("النشر مع صورة ← بيبيّن بالمتجر فوراً، وصفحته وتصنيفه بيتجدّدوا", async () => {
    const [v] = await variantsOf(productId);
    const img = image();
    const result = await save(
      input({
        id: productId,
        intent: "publish",
        images: [img],
        variants: [
          { id: v.id, label: "", price: "9.60", compareAt: "", stock: "24", stockBefore: 24 },
        ],
      }),
    );
    expect(result).toMatchObject({ ok: true, data: { id: productId, status: "active" } });

    const product = await getProduct("ar", slug);
    expect(product?.name).toBe(`سيروم اختبار ${suffix}`);
    const paths = vi.mocked(revalidateLocalePath).mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        `/products/${slug}`,
        `/أب-${suffix}`,
        `/أب-${suffix}/ابن-${suffix}`,
        "/",
        "/products",
      ]),
    );
    const images = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId));
    expect(images).toMatchObject([{ storageKey: img.storageKey, sortOrder: 0 }]);
    // ما في حركة جديدة (الكمية ما تغيّرت)
    expect(await movementsOf(productId)).toHaveLength(1);
  });

  it("تغيير الاسم بعد النشر ما بيغيّر الـ slug", async () => {
    const form = await loadAdminProductForm(productId);
    const v = form!.variants[0];
    const result = await save(
      input({
        id: productId,
        intent: "publish",
        name: `اسم جديد ${suffix}`,
        images: form!.images.map(({ storageKey, width, height }) => ({
          storageKey,
          width,
          height,
        })),
        variants: [
          { id: v.id, label: "", price: "9.60", compareAt: "", stock: "24", stockBefore: 24 },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    const [tr] = await db
      .select()
      .from(productTranslations)
      .where(eq(productTranslations.productId, productId));
    expect(tr).toMatchObject({ slug, name: `اسم جديد ${suffix}` });
  });

  it("المخزون: فرق بحركة باسم الأدمن، وكمية تغيّرت بالـ DB ← STOCK_CHANGED", async () => {
    const form = (await loadAdminProductForm(productId))!;
    const base = {
      id: productId,
      intent: "publish" as const,
      images: form.images.map(({ storageKey, width, height }) => ({ storageKey, width, height })),
    };
    const v = form.variants[0];

    // حجز لطلب (من «طلب» تاني) بعد ما انفتح الفورم ما بيغيّر onHand — والنزول تحت المحجوز ممنوع
    await db.transaction((tx) =>
      applyStockMovement(tx, { variantId: v.id, type: "order_reserved", reservedDelta: 5 }),
    );
    expect(
      await save(
        input({
          ...base,
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "3", stockBefore: 24 },
          ],
        }),
      ),
    ).toMatchObject({ ok: false, code: "STOCK_BELOW_RESERVED", details: { index: 0 } });

    expect(
      await save(
        input({
          ...base,
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "20", stockBefore: 23 },
          ],
        }),
      ),
    ).toMatchObject({ ok: false, code: "STOCK_CHANGED" });

    expect(
      await save(
        input({
          ...base,
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "20", stockBefore: 24 },
          ],
        }),
      ),
    ).toMatchObject({ ok: true });
    const [after] = await variantsOf(productId);
    expect(after).toMatchObject({ stockOnHand: 20, stockReserved: 5 });
    expect((await movementsOf(productId)).at(-1)).toMatchObject({
      type: "count_adjustment",
      onHandDelta: -4,
      createdBy: admin,
    });
  });

  it("تاريخ الانتهاء بيسجّل دفعة للكمية المضافة، وبدون كمية مضافة مرفوض", async () => {
    const form = (await loadAdminProductForm(productId))!;
    const base = {
      id: productId,
      intent: "publish" as const,
      images: form.images.map(({ storageKey, width, height }) => ({ storageKey, width, height })),
    };
    const v = form.variants[0];
    expect(
      await save(
        input({
          ...base,
          expiry: "05/2027",
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "20", stockBefore: 20 },
          ],
        }),
      ),
    ).toMatchObject({ ok: false, code: "EXPIRY_NEEDS_STOCK" });

    expect(
      await save(
        input({
          ...base,
          expiry: "05/2027",
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "30", stockBefore: 20 },
          ],
        }),
      ),
    ).toMatchObject({ ok: true });
    const [batch] = await db.select().from(stockBatches).where(eq(stockBatches.variantId, v.id));
    expect(batch).toMatchObject({ quantity: 10, expiryDate: "2027-05-31", createdBy: admin });
    expect((await movementsOf(productId)).at(-1)).toMatchObject({
      type: "restock",
      onHandDelta: 10,
      batchId: batch.id,
    });
    expect((await loadAdminProductForm(productId))!.nearestExpiry).toBe("2027-05-31");
  });

  it("أحجام: حجم جديد بمخزونه، والرجوع لحجم واحد بيوقف الباقي", async () => {
    const form = (await loadAdminProductForm(productId))!;
    const images = form.images.map(({ storageKey, width, height }) => ({
      storageKey,
      width,
      height,
    }));
    const v = form.variants[0];
    expect(
      await save(
        input({
          id: productId,
          intent: "publish",
          images,
          hasVariants: true,
          variants: [
            {
              id: v.id,
              label: "30 مل",
              price: "9.60",
              compareAt: "",
              stock: "30",
              stockBefore: 30,
            },
            { label: "50 مل", price: "14", compareAt: "", stock: "7" },
          ],
        }),
      ),
    ).toMatchObject({ ok: true });
    let rows = await variantsOf(productId);
    expect(rows).toMatchObject([
      { id: v.id, isDefault: false, optionLabel: { ar: "30 مل" }, isActive: true },
      { isDefault: false, optionLabel: { ar: "50 مل" }, priceUsdCents: 1400, stockOnHand: 7 },
    ]);
    expect((await movementsOf(productId)).at(-1)).toMatchObject({
      type: "restock",
      onHandDelta: 7,
      createdBy: admin,
    });

    expect(
      await save(
        input({
          id: productId,
          intent: "publish",
          images,
          variants: [
            { id: v.id, label: "", price: "9.60", compareAt: "", stock: "30", stockBefore: 30 },
          ],
        }),
      ),
    ).toMatchObject({ ok: true });
    rows = await variantsOf(productId);
    expect(rows).toMatchObject([
      { id: v.id, isDefault: true, optionLabel: null, isActive: true },
      { isActive: false },
    ]);
  });

  it("مميز، وأرشفة ← 404 بالمتجر، وإرجاع كمسودة", async () => {
    expect(await setProductFeaturedAction({ productId, featured: true })).toEqual({
      ok: true,
      data: undefined,
    });
    const [p] = await db.select().from(products).where(eq(products.id, productId));
    expect(p.isFeatured).toBe(true);

    expect(await setProductStatusAction({ productId, status: "archived" })).toMatchObject({
      ok: true,
    });
    expect(await getProduct("ar", slug)).toBeNull();
    expect(vi.mocked(revalidateLocalePath).mock.calls.map((c) => c[0])).toContain(
      `/products/${slug}`,
    );
    const list = await listAdminProducts({ tab: "archived", q: suffix, page: 1 });
    expect(list.rows.map((r) => r.id)).toContain(productId);

    expect(await setProductStatusAction({ productId, status: "draft" })).toMatchObject({
      ok: true,
    });
    const [after] = await db.select().from(products).where(eq(products.id, productId));
    expect(after.status).toBe("draft");
  });
});

describe("التحقق", () => {
  it("تصنيف إله أبناء ← CATEGORY_INVALID، والتصنيف المفرد مقبول", async () => {
    await loginAs(admin);
    expect(await save(input({ categoryId: parentId, name: `أب ${suffix}` }))).toMatchObject({
      ok: false,
      code: "CATEGORY_INVALID",
    });
    const ok = await save(
      input({
        categoryId: leafRootId,
        name: `مفرد ${suffix}`,
        variants: [{ label: "", price: "5", compareAt: "", stock: "0" }],
      }),
    );
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    // بدون مخزون ← بدون حركة
    expect(await movementsOf(ok.data.id)).toEqual([]);
  });

  it("صورة منتج تاني مرفوضة", async () => {
    const result = await save(
      input({
        name: `صورة غريبة ${suffix}`,
        images: [{ storageKey: `products/999999/${randomUUID()}.webp`, width: 1, height: 1 }],
      }),
    );
    expect(result).toMatchObject({ ok: false, code: "PRODUCT_IMAGE_INVALID" });
  });

  it("السعر قبل الخصم لازم أعلى، والسعر لازم أكبر من صفر", async () => {
    const result = await save(
      input({ variants: [{ label: "", price: "0", compareAt: "", stock: "0" }] }),
    );
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { "variants.0.price": "invalid_price" },
    });
    const result2 = await save(
      input({ variants: [{ label: "", price: "10", compareAt: "9", stock: "0" }] }),
    );
    expect(result2).toMatchObject({
      fieldErrors: { "variants.0.compareAt": "invalid_compare_price" },
    });
  });
});

/** رفع صورة JPEG بالأكشن ← مفتاحها على R2 (بالذاكرة) */
async function upload(width: number, height: number): Promise<string> {
  const jpeg = await sharp({
    create: { width, height, channels: 3, background: "#c08080" },
  })
    .jpeg()
    .toBuffer();
  const form = new FormData();
  form.set("file", new File([new Uint8Array(jpeg)], "p.jpg", { type: "image/jpeg" }));
  form.set("productId", "");
  const result = await uploadProductImageAction(form);
  if (!result.ok) throw new Error(`upload failed: ${result.code}`);
  return result.data.storageKey;
}

const ref = (storageKey: string) => ({ storageKey, width: 1600, height: 1600 });
const widthOf = async (key: string) => {
  const body = stored.get(key);
  return body ? (await sharp(body).metadata()).width : undefined;
};

describe("رفع الصور", () => {
  it("WebP على products/new، بدون EXIF", async () => {
    await loginAs(admin);
    const jpeg = await sharp({
      create: { width: 2400, height: 1200, channels: 3, background: "#c08080" },
    })
      .withExif({ IFD0: { Make: "TestCam" } })
      .jpeg()
      .toBuffer();
    const form = new FormData();
    form.set("file", new File([new Uint8Array(jpeg)], "p.jpg", { type: "image/jpeg" }));
    form.set("productId", "");
    const result = await uploadProductImageAction(form);
    expect(result).toMatchObject({ ok: true, data: { width: 1600, height: 800 } });
    if (!result.ok) return;
    expect(result.data.storageKey).toMatch(/^products\/new\/[0-9a-f-]{36}\.webp$/);
    const meta = await sharp(stored.get(result.data.storageKey)!).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
  });

  it("بعد الرد: النسخ 480 و 960 جنب الأصلية", async () => {
    await loginAs(admin);
    const key = await upload(2400, 1200);
    await flushAfter();
    const base = key.slice(0, -".webp".length);
    expect(await widthOf(`${base}-480.webp`)).toBe(480);
    expect(await widthOf(`${base}-960.webp`)).toBe(960);
  });

  it("صورة انشالت بالحفظ ← بتنحذف من R2 مع نسخها", async () => {
    await loginAs(admin);
    const first = await upload(1600, 1600);
    await flushAfter();
    const created = await save(
      input({ name: `صور ${randomUUID().slice(0, 6)}`, images: [ref(first)] }),
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const second = await upload(1600, 1600);
    await flushAfter();
    const replaced = await save(
      input({ id: created.data.id, name: `صور ${suffix}-2`, images: [ref(second)] }),
    );
    expect(replaced.ok).toBe(true);
    await flushAfter();

    const keys = (k: string) => [k, `${k.slice(0, -5)}-480.webp`, `${k.slice(0, -5)}-960.webp`];
    for (const k of keys(first)) expect(stored.has(k)).toBe(false);
    for (const k of keys(second)) expect(stored.has(k)).toBe(true);
  });

  it("ملف مش صورة ← IMAGE_TYPE_NOT_ALLOWED", async () => {
    const form = new FormData();
    form.set("file", new File([new TextEncoder().encode("%PDF-1.4 hello")], "x.pdf"));
    expect(await uploadProductImageAction(form)).toMatchObject({
      ok: false,
      code: "IMAGE_TYPE_NOT_ALLOWED",
    });
  });
});
