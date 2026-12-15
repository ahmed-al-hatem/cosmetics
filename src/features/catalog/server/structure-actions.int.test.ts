import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productTranslations,
  products,
  users,
} from "@/db/schema";
import type { BrandFormInput, CategoryFormInput } from "@/features/catalog/schemas";
import { createTestUser } from "@/test/fixtures";

/**
 * التصنيفات والماركات باللوحة: الجلسة وهمية، والكتابة حقيقية على Neon branch الـ test. الـ
 * revalidate مراقَب، و `findCategory` (قراءة المتجر) بدون كاش.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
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
const storageDelete = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/storage", () => ({
  publicUrl: (key: string) => `https://cdn.test/${key}`,
  getStorage: () => ({ delete: storageDelete }),
}));
// `after()` برا request ← منجمّع شغل الخلفية (الحذف من R2) ومنستناه بـ flushAfter()
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)),
}));
const flushAfter = async () => {
  await Promise.all(pending.splice(0));
};
afterEach(flushAfter);
/** المفاتيح اللي انحذفت من الـ bucket العام بعد ما يخلص شغل الخلفية */
const deletedKeys = async () => {
  await flushAfter();
  return storageDelete.mock.calls.map((c) => (c as unknown[])[1]);
};

const { updateTag } = await import("next/cache");
const { revalidateLocalePath } = await import("@/i18n/revalidate");
const {
  deleteBrandAction,
  moveCategoryAction,
  saveBrandAction,
  saveCategoryAction,
  setCategoryActiveAction,
  uploadBrandLogoAction,
  uploadCategoryImageAction,
} = await import("./structure-actions");
const { findCategory } = await import("./queries");
const { listAdminBrands, listAdminCategories } = await import("./structure");

const suffix = randomUUID().slice(0, 8);
let admin: string;
let bannedAdmin: string;
let customer: string;
const createdCategories: number[] = [];
const createdBrands: number[] = [];
const createdProducts: number[] = [];

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

function categoryInput(overrides: Partial<CategoryFormInput> = {}): CategoryFormInput {
  return {
    name: `تصنيف ${suffix}`,
    slug: "",
    parentId: null,
    description: "",
    metaTitle: "",
    metaDescription: "",
    ...overrides,
  };
}

async function createCategory(overrides: Partial<CategoryFormInput> = {}) {
  const result = await saveCategoryAction(categoryInput(overrides));
  if (!result.ok) throw new Error(`saveCategoryAction: ${result.code}`);
  createdCategories.push(result.data.id);
  return result.data.id;
}

async function createBrand(overrides: Partial<BrandFormInput> = {}) {
  const result = await saveBrandAction({
    name: `Brand ${suffix}`,
    nameAr: "",
    slug: "",
    ...overrides,
  });
  if (!result.ok) throw new Error(`saveBrandAction: ${result.code}`);
  createdBrands.push(result.data.id);
  return result.data.id;
}

async function productIn(categoryId: number, brandId: number | null = null, name = "منتج") {
  const [p] = await db
    .insert(products)
    .values({ categoryId, brandId, status: "active" })
    .returning({ id: products.id });
  await db.insert(productTranslations).values({
    productId: p.id,
    locale: "ar",
    name,
    slug: `p-${randomUUID().slice(0, 8)}`,
  });
  createdProducts.push(p.id);
  return p.id;
}

const slugOf = async (categoryId: number) =>
  (
    await db
      .select({ slug: categoryTranslations.slug })
      .from(categoryTranslations)
      .where(eq(categoryTranslations.categoryId, categoryId))
  )[0]?.slug;

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
});

afterAll(async () => {
  if (createdProducts.length)
    await db.delete(products).where(inArray(products.id, createdProducts));
  if (createdCategories.length) {
    // الأبناء قبل الآباء (restrict)
    const rows = await db
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(inArray(categories.id, createdCategories));
    const children = rows.filter((r) => r.parentId !== null).map((r) => r.id);
    if (children.length) await db.delete(categories).where(inArray(categories.id, children));
    await db.delete(categories).where(inArray(categories.id, createdCategories));
  }
  if (createdBrands.length) await db.delete(brands).where(inArray(brands.id, createdBrands));
  await db.delete(users).where(inArray(users.id, [admin, bannedAdmin, customer]));
});

beforeEach(async () => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidateLocalePath).mockClear();
  await loginAs(admin);
});

describe("الصلاحيات", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما بينكتب شي", async (_label, who, code) => {
    await loginAs(who());
    const name = `ممنوع ${randomUUID().slice(0, 8)}`;
    const results = await Promise.all([
      saveCategoryAction(categoryInput({ name })),
      saveBrandAction({ name: `Denied ${suffix}`, nameAr: "", slug: "" }),
      moveCategoryAction({ categoryId: 1, direction: "up" }),
      setCategoryActiveAction({ categoryId: 1, active: false }),
      deleteBrandAction({ brandId: 1 }),
    ]);
    for (const r of results) expect(r).toMatchObject({ ok: false, code });
    const written = await db
      .select()
      .from(categoryTranslations)
      .where(eq(categoryTranslations.name, name));
    expect(written).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });
});

describe("التصنيفات", () => {
  it("رابط محجوز بيترفض بخطأ على الحقل وما بينكتب شي", async () => {
    const result = await saveCategoryAction(categoryInput({ name: "منتجات" }));
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { slug: "invalid_slug_reserved" },
    });
  });

  it("إنشاء مستوى أول وفرعي — الصفحة بتبيّن بالمتجر، والرابط مستخدم ← CATEGORY_SLUG_TAKEN", async () => {
    const root = await createCategory({ name: `بشرة ${suffix}` });
    const child = await createCategory({ name: `سيروم ${suffix}`, parentId: root });

    expect(await slugOf(root)).toBe(`بشرة-${suffix}`);
    const found = await findCategory("ar", `بشرة-${suffix}`, `سيروم-${suffix}`);
    expect(found?.category.id).toBe(child);
    expect(updateTag).toHaveBeenCalledWith("catalog");
    expect(revalidateLocalePath).toHaveBeenCalledWith(`/بشرة-${suffix}/سيروم-${suffix}`);

    const dup = await saveCategoryAction(categoryInput({ name: `بشرة ${suffix}` }));
    expect(dup).toMatchObject({ ok: false, code: "CATEGORY_SLUG_TAKEN" });
  });

  it("المستوى الثالث بيترفض (تحت فرعي، أو نقل تصنيف إله أبناء تحت أب)", async () => {
    const root = await createCategory({ name: `أ ${suffix}` });
    const child = await createCategory({ name: `ب ${suffix}`, parentId: root });
    const other = await createCategory({ name: `ج ${suffix}` });

    const third = await saveCategoryAction(categoryInput({ name: `د ${suffix}`, parentId: child }));
    expect(third).toMatchObject({ ok: false, code: "CATEGORY_THIRD_LEVEL" });

    const moveParent = await saveCategoryAction(
      categoryInput({ id: root, name: `أ ${suffix}`, parentId: other }),
    );
    expect(moveParent).toMatchObject({ ok: false, code: "CATEGORY_THIRD_LEVEL" });

    const self = await saveCategoryAction(
      categoryInput({ id: other, name: `ج ${suffix}`, parentId: other }),
    );
    expect(self).toMatchObject({ ok: false, code: "CATEGORY_PARENT_INVALID" });

    const [row] = await db.select().from(categories).where(eq(categories.id, root));
    expect(row?.parentId).toBeNull();
  });

  it("تصنيف فيه منتجات مباشرة ما بياخد أبناء", async () => {
    const root = await createCategory({ name: `هـ ${suffix}` });
    await productIn(root);
    const result = await saveCategoryAction(categoryInput({ name: `و ${suffix}`, parentId: root }));
    expect(result).toMatchObject({ ok: false, code: "CATEGORY_HAS_PRODUCTS" });
  });

  it("تعديل الاسم والرابط بيجدّد الصفحة القديمة والجديدة وصفحات الأبناء", async () => {
    const root = await createCategory({ name: `شعر ${suffix}` });
    await createCategory({ name: `شامبو ${suffix}`, parentId: root });
    vi.mocked(revalidateLocalePath).mockClear();

    const result = await saveCategoryAction(
      categoryInput({ id: root, name: `عناية الشعر ${suffix}`, slug: "", metaTitle: "عنوان" }),
    );
    expect(result).toEqual({ ok: true, data: { id: root } });

    const paths = vi.mocked(revalidateLocalePath).mock.calls.map((c) => c[0]);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/",
        "/products",
        `/شعر-${suffix}`,
        `/شعر-${suffix}/شامبو-${suffix}`,
        `/عناية-الشعر-${suffix}`,
        `/عناية-الشعر-${suffix}/شامبو-${suffix}`,
      ]),
    );
    expect(updateTag).toHaveBeenCalledWith("catalog");
    expect(await findCategory("ar", `شعر-${suffix}`)).toBeNull();
    expect((await findCategory("ar", `عناية-الشعر-${suffix}`))?.category.metaTitle).toBe("عنوان");
  });

  it("الترتيب بالأسهم بين الإخوة", async () => {
    const root = await createCategory({ name: `ترتيب ${suffix}` });
    const a = await createCategory({ name: `ت1 ${suffix}`, parentId: root });
    const b = await createCategory({ name: `ت2 ${suffix}`, parentId: root });
    const c = await createCategory({ name: `ت3 ${suffix}`, parentId: root });
    const order = async () =>
      (await listAdminCategories()).find((r) => r.id === root)!.children.map((x) => x.id);

    expect(await order()).toEqual([a, b, c]);
    expect(await moveCategoryAction({ categoryId: c, direction: "up" })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await order()).toEqual([a, c, b]);
    await moveCategoryAction({ categoryId: a, direction: "up" }); // أول واحد — ما بيتغيّر شي
    expect(await order()).toEqual([a, c, b]);
    await moveCategoryAction({ categoryId: a, direction: "down" });
    expect(await order()).toEqual([c, a, b]);
  }, 90_000); // 10 كتابات متتالية — الاتصال المحلي بـ Neon بطيء

  it("الأرشفة بتخفي التصنيف من المتجر (404) والإرجاع بيرجّعه", async () => {
    const root = await createCategory({ name: `أرشيف ${suffix}` });
    const slug = `أرشيف-${suffix}`;

    expect(await setCategoryActiveAction({ categoryId: root, active: false })).toMatchObject({
      ok: true,
    });
    expect(await findCategory("ar", slug)).toBeNull();
    expect(revalidateLocalePath).toHaveBeenCalledWith(`/${slug}`);

    await setCategoryActiveAction({ categoryId: root, active: true });
    expect((await findCategory("ar", slug))?.category.id).toBe(root);
  });
});

describe("صورة التصنيف", () => {
  const key = () => `categories/${randomUUID()}.webp`;

  it("بتنحفظ مع التصنيف وبتطلع بالشجرة؛ تبديلها أو إزالتها بيحذف القديمة من R2", async () => {
    storageDelete.mockClear();
    const first = key();
    const id = await createCategory({ name: `صورة ${suffix}`, imageKey: first });
    const node = (await listAdminCategories()).find((c) => c.id === id);
    expect(node).toMatchObject({ imageKey: first, imageUrl: `https://cdn.test/${first}` });
    expect(await deletedKeys()).toEqual([]);

    // القديمة مع نسختيها (480 و 960)
    const withVariants = (k: string) => [
      k,
      k.replace(/\.webp$/, "-480.webp"),
      k.replace(/\.webp$/, "-960.webp"),
    ];
    const second = key();
    const replaced = await saveCategoryAction(
      categoryInput({ id, name: `صورة ${suffix}`, imageKey: second }),
    );
    expect(replaced.ok).toBe(true);
    expect(await deletedKeys()).toEqual(withVariants(first));

    // نفس الصورة ← ما بينحذف شي
    storageDelete.mockClear();
    await saveCategoryAction(categoryInput({ id, name: `صورة ${suffix}`, imageKey: second }));
    expect(await deletedKeys()).toEqual([]);

    await saveCategoryAction(categoryInput({ id, name: `صورة ${suffix}`, imageKey: "" }));
    expect(await deletedKeys()).toEqual(withVariants(second));
    const [row] = await db
      .select({ imageKey: categories.imageKey })
      .from(categories)
      .where(eq(categories.id, id));
    expect(row?.imageKey).toBeNull();
  });

  it("مفتاح مش من الرفع (مسار تاني) بيترفض", async () => {
    const result = await saveCategoryAction(
      categoryInput({ name: `غلط ${suffix}`, imageKey: "products/1/x.webp" }),
    );
    expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  });

  it("الرفع بيرفض غير الأدمن", async () => {
    await loginAs(customer);
    const data = new FormData();
    data.set("file", new File([new Uint8Array([1, 2, 3])], "a.jpg"));
    expect(await uploadCategoryImageAction(data)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("شعار الماركة", () => {
  const key = () => `brands/${randomUUID()}.webp`;

  it("بينحفظ ويطلع بالقائمة وصفحة الماركة؛ تبديله وحذف الماركة بيحذفوا الشعار من R2", async () => {
    storageDelete.mockClear();
    const first = key();
    const result = await saveBrandAction({
      name: `Logo ${suffix}`,
      nameAr: "",
      slug: "",
      logoKey: first,
    });
    if (!result.ok) throw new Error(result.code);
    const id = result.data.id;
    createdBrands.push(id);
    expect((await listAdminBrands()).find((b) => b.id === id)).toMatchObject({
      logoKey: first,
      logoUrl: `https://cdn.test/${first}`,
    });

    const second = key();
    expect(
      (await saveBrandAction({ id, name: `Logo ${suffix}`, nameAr: "", slug: "", logoKey: second }))
        .ok,
    ).toBe(true);
    // شعارات الماركات ما إلها نسخ ← الأصلية بس
    expect(await deletedKeys()).toEqual([first]);

    storageDelete.mockClear();
    expect((await deleteBrandAction({ brandId: id })).ok).toBe(true);
    expect(await deletedKeys()).toEqual([second]);
  });

  it("مفتاح مش من الرفع ← INVALID_INPUT؛ الرفع بيرفض غير الأدمن", async () => {
    expect(
      await saveBrandAction({ name: `Bad ${suffix}`, nameAr: "", slug: "", logoKey: "x/y.webp" }),
    ).toMatchObject({ ok: false, code: "INVALID_INPUT" });

    await loginAs(customer);
    const data = new FormData();
    data.set("file", new File([new Uint8Array([1, 2, 3])], "a.png"));
    expect(await uploadBrandLogoAction(data)).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("الماركات", () => {
  it("تغيير الاسم بيعيد فهرسة البحث لمنتجاتها، وتغيير الرابط بيجدّد الصفحتين", async () => {
    const root = await createCategory({ name: `ماركات-تصنيف ${suffix}` });
    const brand = await createBrand({ name: `Old ${suffix}` });
    const product = await productIn(root, brand, "كريم");
    // search_text بيتعبّى بالكتابة الأولى عادة؛ هون بنكتبه يدوياً بقيمة قديمة
    await db
      .update(productTranslations)
      .set({ searchText: "قديم" })
      .where(eq(productTranslations.productId, product));
    vi.mocked(revalidateLocalePath).mockClear();

    const result = await saveBrandAction({
      id: brand,
      name: `New ${suffix}`,
      nameAr: "نيو",
      slug: `new-${suffix}`,
    });
    expect(result).toEqual({ ok: true, data: { id: brand } });

    const [tr] = await db
      .select({ searchText: productTranslations.searchText })
      .from(productTranslations)
      .where(eq(productTranslations.productId, product));
    expect(tr?.searchText).toContain(`new ${suffix}`);
    expect(tr?.searchText).toContain("نيو");
    expect(vi.mocked(revalidateLocalePath).mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining([`/brands/old-${suffix}`, `/brands/new-${suffix}`]),
    );
  });

  it("رابط مستخدم ← BRAND_SLUG_TAKEN", async () => {
    await createBrand({ name: `Taken ${suffix}` });
    const result = await saveBrandAction({
      name: `Other ${suffix}`,
      nameAr: "",
      slug: `taken-${suffix}`,
    });
    expect(result).toMatchObject({ ok: false, code: "BRAND_SLUG_TAKEN" });
  });

  it("ماركة عليها منتج (حتى مؤرشف) ما بتنحذف؛ بدون منتجات بتنحذف", async () => {
    const root = await createCategory({ name: `حذف ${suffix}` });
    const used = await createBrand({ name: `Used ${suffix}` });
    const product = await productIn(root, used);
    await db.update(products).set({ status: "archived" }).where(eq(products.id, product));
    expect(await deleteBrandAction({ brandId: used })).toMatchObject({
      ok: false,
      code: "BRAND_IN_USE",
    });

    const unused = await createBrand({ name: `Unused ${suffix}` });
    expect(await deleteBrandAction({ brandId: unused })).toEqual({ ok: true, data: undefined });
    expect(await db.select().from(brands).where(eq(brands.id, unused))).toEqual([]);
    expect(revalidateLocalePath).toHaveBeenCalledWith(`/brands/unused-${suffix}`);
  });
});
