import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { setStorage } from "@/lib/storage";
import { MemoryStorage } from "@/test/memory-storage";
import { fillMissingVariants, orderSourceKeys, planMissingVariants } from "./variant-fill";

// الوحدة بتمرّر المفاتيح بـ sourceKeys، فما في DB (الاستيراد بس بدو DATABASE_URL)
vi.mock("@/db", () => ({ db: {} }));

let storage: MemoryStorage;
let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  storage = new MemoryStorage();
  setStorage(storage);
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  setStorage(null);
  errorLog.mockRestore();
});

const original = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#80a0c0" } })
    .webp({ quality: 80 })
    .toBuffer();

const keysOf = (...keys: string[]) => ({ sourceKeys: async () => keys });

describe("orderSourceKeys", () => {
  it("بانر ← تصنيفات ← منتجات، كل مجموعة مرتبة، بدون مكرر ولا فاضي", () => {
    expect(
      orderSourceKeys({
        banners: ["banners/b.webp", undefined],
        categories: ["categories/z.webp", null, "categories/a.webp"],
        products: ["products/new/x.webp", "products/2/y.webp", "products/2/y.webp", ""],
      }),
    ).toEqual([
      "banners/b.webp",
      "categories/a.webp",
      "categories/z.webp",
      "products/2/y.webp",
      "products/new/x.webp",
    ]);
  });

  it("شعار ماركة بينشال، ومفتاح مش .webp بينسجل وبينشال", () => {
    expect(
      orderSourceKeys({
        banners: [],
        categories: ["brands/l.webp"],
        products: ["products/1/a.jpg"],
      }),
    ).toEqual([]);
    expect(errorLog).toHaveBeenCalledWith("image variants: bad key", { key: "products/1/a.jpg" });
    expect(errorLog).toHaveBeenCalledTimes(1);
  });
});

describe("planMissingVariants", () => {
  it("كاملة ← ما بتطلع؛ ناقصها عرض ← هالعرض بس", () => {
    const existing = new Set([
      "products/1/a-480.webp",
      "products/1/a-960.webp",
      "products/1/b-480.webp",
    ]);
    expect(planMissingVariants(["products/1/a.webp", "products/1/b.webp"], existing)).toEqual([
      { key: "products/1/b.webp", missing: [960] },
    ]);
  });

  it("بانر ← 960 و 1600، وشعار ماركة ← ولا شي", () => {
    expect(planMissingVariants(["banners/x.webp", "brands/l.webp"], new Set())).toEqual([
      { key: "banners/x.webp", missing: [960, 1600] },
    ]);
  });
});

describe("fillMissingVariants", () => {
  it("بيعمل الناقص بس، وتشغيل تاني بعده ما بيعمل شي", async () => {
    storage.seed("public", "products/1/a.webp", await original(1600, 800));
    storage.seed("public", "products/1/a-480.webp", new Uint8Array([1])); // موجودة من قبل
    storage.seed("public", "categories/c.webp", await original(300, 300));
    storage.seed("public", "banners/b.webp", await original(1600, 600));
    const keys = keysOf("banners/b.webp", "categories/c.webp", "products/1/a.webp");

    const first = await fillMissingVariants(keys);
    expect(first).toEqual({
      dryRun: false,
      originals: 3,
      complete: 0,
      pending: 3,
      missingVariants: 5,
      processed: 3,
      written: 2, // banner 960، product 960
      copied: 3, // banner 1600، category 480 + 960
      failed: 0,
      missingOriginal: 0,
      remaining: false,
    });
    // الـ 480 الموجودة ما انعاد كتابتها، والأصليات ما انلمست
    expect(storage.puts).not.toContain("products/1/a-480.webp");
    expect(storage.puts.every((k) => /-\d+\.webp$/.test(k))).toBe(true);
    expect(
      await sharp((await storage.get("public", "products/1/a-960.webp"))!).metadata(),
    ).toMatchObject({ width: 960, height: 480 });

    storage.puts = [];
    const second = await fillMissingVariants(keys);
    expect(second).toMatchObject({ complete: 3, pending: 0, processed: 0, written: 0, copied: 0 });
    expect(second.remaining).toBe(false);
    expect(storage.puts).toEqual([]);
  });

  it("dryRun ← بيعدّ الناقص وما بيقرا ولا بيكتب شي", async () => {
    storage.seed("public", "products/1/a.webp", await original(1600, 800));
    const res = await fillMissingVariants({ ...keysOf("products/1/a.webp"), dryRun: true });
    expect(res).toMatchObject({
      dryRun: true,
      originals: 1,
      pending: 1,
      missingVariants: 2,
      processed: 0,
      remaining: true,
    });
    expect(storage.puts).toEqual([]);
    expect(storage.gets).toEqual([]);
  });

  it("أصلية مش موجودة على R2 ← missingOriginal، والباقي بيكمّل", async () => {
    storage.seed("public", "products/1/b.webp", await original(1600, 800));
    const res = await fillMissingVariants(keysOf("products/1/a.webp", "products/1/b.webp"));
    expect(res).toMatchObject({ processed: 2, missingOriginal: 1, written: 2, failed: 0 });
    expect(errorLog).toHaveBeenCalledWith("image variants: original missing", {
      key: "products/1/a.webp",
    });
  });

  it("رفع فاشل لصورة وحدة ← بينعد failed، والصورة الجاية بتنعمل", async () => {
    storage.seed("public", "products/1/a.webp", await original(1600, 800));
    storage.seed("public", "products/1/b.webp", await original(1600, 800));
    storage.failPuts.add("products/1/a-480.webp");
    const res = await fillMissingVariants({
      ...keysOf("products/1/a.webp", "products/1/b.webp"),
      concurrency: 1,
    });
    expect(res).toMatchObject({ processed: 2, written: 3, failed: 1, remaining: false });
    expect(storage.has("public", "products/1/b-480.webp")).toBe(true);
  });

  it("قراءة الأصلية بترمي ← failed بعدد الناقص، بدون رمي", async () => {
    storage.get = async () => {
      throw new Error("R2 down");
    };
    const res = await fillMissingVariants(keysOf("banners/b.webp"));
    expect(res).toMatchObject({ processed: 1, failed: 2, written: 0 });
  });

  it("الوقت خلص ← بيوقف مع remaining: true، والتشغيل الجاي بيكمّل الباقي", async () => {
    for (const k of ["products/1/a.webp", "products/1/b.webp", "products/1/c.webp"]) {
      storage.seed("public", k, await original(800, 800));
    }
    const keys = keysOf("products/1/a.webp", "products/1/b.webp", "products/1/c.webp");
    // ساعة مزيّفة: كل قراءة بتقدّم 100ms؛ الميزانية بتكفي أول صورة بس
    let t = 0;
    const now = () => (t += 100);
    const first = await fillMissingVariants({ ...keys, concurrency: 1, budgetMs: 150, now });
    expect(first).toMatchObject({ pending: 3, processed: 1, remaining: true });

    const second = await fillMissingVariants(keys);
    expect(second).toMatchObject({ complete: 1, pending: 2, processed: 2, remaining: false });
  });

  it("قائمة الـ bucket بتفشل ← بيرمي (الـ route بيرجّع 500)", async () => {
    storage.list = async () => {
      throw new Error("R2 down");
    };
    await expect(fillMissingVariants(keysOf("products/1/a.webp"))).rejects.toThrow("R2 down");
  });
});
