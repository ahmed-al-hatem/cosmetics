import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { setStorage, type Bucket, type ObjectStorage } from "@/lib/storage";
import { deletePublicImages, generateVariants } from "./image-variants";

type Put = { bucket: Bucket; key: string; body: Uint8Array; contentType: string };
let puts: Put[];
let deletes: string[];
/** عدد مرات فشل الرفع قبل ما ينجح (لكل مفتاح) */
let putFailures: Map<string, number>;
let deleteFails: Set<string>;
let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  puts = [];
  deletes = [];
  putFailures = new Map();
  deleteFails = new Set();
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  const storage: ObjectStorage = {
    async put(bucket, key, body, contentType) {
      const left = putFailures.get(key) ?? 0;
      if (left > 0) {
        putFailures.set(key, left - 1);
        throw new Error("R2 down");
      }
      puts.push({ bucket, key, body, contentType });
    },
    async delete(_bucket, key) {
      deletes.push(key);
      if (deleteFails.has(key)) throw new Error("R2 down");
    },
    async get() {
      return null;
    },
    async list() {
      return [];
    },
    async signedGetUrl() {
      return "";
    },
  };
  setStorage(storage);
});
afterEach(() => {
  setStorage(null);
  errorLog.mockRestore();
});

/** أصلية متل اللي بيحفظها processPublicImage: WebP بدون metadata */
const original = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#c08080" } })
    .webp({ quality: 80 })
    .toBuffer();

const meta = (body: Uint8Array) => sharp(body).metadata();
const put = (key: string) => puts.find((p) => p.key === key);
const opts = { retryDelayMs: 0 };

describe("generateVariants", () => {
  it("منتج 1600×800 ← 480×240 و 960×480 WebP بدون EXIF/XMP", async () => {
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), opts);
    expect(res).toEqual({
      key: "products/42/ab.webp",
      written: [480, 960],
      copied: [],
      failed: [],
    });
    expect(puts.map((p) => p.key)).toEqual(["products/42/ab-480.webp", "products/42/ab-960.webp"]);
    for (const [key, w, h] of [
      ["products/42/ab-480.webp", 480, 240],
      ["products/42/ab-960.webp", 960, 480],
    ] as const) {
      const p = put(key)!;
      expect(p).toMatchObject({ bucket: "public", contentType: "image/webp" });
      const m = await meta(p.body);
      expect(m).toMatchObject({ format: "webp", width: w, height: h });
      expect(m.exif).toBeUndefined();
      expect(m.xmp).toBeUndefined();
    }
  });

  it("عمودي 900×1600 ← 480×853، والـ 960 نسخة من الأصلية", async () => {
    const source = await original(900, 1600);
    const res = await generateVariants("products/new/ab.webp", source, opts);
    expect(res).toMatchObject({ written: [480], copied: [960], failed: [] });
    expect(await meta(put("products/new/ab-480.webp")!.body)).toMatchObject({
      width: 480,
      height: 853,
    });
    // نفس البايتات بالضبط، بدون إعادة ضغط
    expect(Buffer.from(put("products/new/ab-960.webp")!.body).equals(source)).toBe(true);
  });

  it("صغيرة 300×300 ← ما بتكبر: النسختين نسخ من الأصلية", async () => {
    const source = await original(300, 300);
    const res = await generateVariants("categories/ab.webp", source, opts);
    expect(res).toMatchObject({ written: [], copied: [480, 960], failed: [] });
    for (const key of ["categories/ab-480.webp", "categories/ab-960.webp"]) {
      expect(Buffer.from(put(key)!.body).equals(source)).toBe(true);
      expect(await meta(put(key)!.body)).toMatchObject({ width: 300, height: 300 });
    }
  });

  it("عرض مساوي للأصلية بالضبط ← نسخة", async () => {
    const res = await generateVariants("products/1/ab.webp", await original(480, 600), opts);
    expect(res).toMatchObject({ copied: [480, 960], written: [] });
  });

  it("بانر 1600×600 ← 960×360، والـ 1600 نسخة من الأصلية", async () => {
    const source = await original(1600, 600);
    const res = await generateVariants("banners/ab.webp", source, opts);
    expect(res).toMatchObject({ written: [960], copied: [1600], failed: [] });
    expect(await meta(put("banners/ab-960.webp")!.body)).toMatchObject({ width: 960, height: 360 });
    expect(Buffer.from(put("banners/ab-1600.webp")!.body).equals(source)).toBe(true);
  });

  it("شعار ماركة ← ولا رفع", async () => {
    const res = await generateVariants("brands/ab.webp", await original(800, 800), opts);
    expect(res).toEqual({ key: "brands/ab.webp", written: [], copied: [], failed: [] });
    expect(puts).toHaveLength(0);
  });

  it("رفع بيفشل مرة وبعدين بينجح ← انكتب", async () => {
    putFailures.set("products/42/ab-480.webp", 1);
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), opts);
    expect(res).toMatchObject({ written: [480, 960], failed: [] });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("رفع بيفشل مرتين ← failed + console.error، بدون رمي، والعرض التاني بيكمل", async () => {
    putFailures.set("products/42/ab-480.webp", 2);
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), opts);
    expect(res).toMatchObject({ written: [960], failed: [480] });
    expect(errorLog).toHaveBeenCalledWith(
      "image variants failed",
      expect.objectContaining({ key: "products/42/ab.webp", width: 480 }),
    );
  });

  it("بايتات تالفة ← ما بيرمي، كل العروض failed، ومنسجّل", async () => {
    const broken = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4]);
    const res = await generateVariants("products/42/ab.webp", broken, opts);
    expect(res).toMatchObject({ written: [], copied: [], failed: [480, 960] });
    expect(puts).toHaveLength(0);
    expect(errorLog).toHaveBeenCalled();
  });
});

describe("generateVariants مع widths (الـ cron، #5)", () => {
  it("بس العرض المطلوب بينكتب", async () => {
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), {
      ...opts,
      widths: [960],
    });
    expect(res).toEqual({ key: "products/42/ab.webp", written: [960], copied: [], failed: [] });
    expect(puts.map((p) => p.key)).toEqual(["products/42/ab-960.webp"]);
  });

  it("عرض مش من عروض المفتاح بينتجاهل (1600 لمنتج)", async () => {
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), {
      ...opts,
      widths: [480, 1600],
    });
    expect(res).toMatchObject({ written: [480], copied: [], failed: [] });
    expect(puts.map((p) => p.key)).toEqual(["products/42/ab-480.webp"]);
  });

  it("بانر ناقصه الـ 1600 بس ← نسخة من الأصلية", async () => {
    const source = await original(1600, 600);
    const res = await generateVariants("banners/ab.webp", source, { ...opts, widths: [1600] });
    expect(res).toMatchObject({ written: [], copied: [1600], failed: [] });
    expect(Buffer.from(put("banners/ab-1600.webp")!.body).equals(source)).toBe(true);
  });

  it("widths فاضية ← ولا رفع", async () => {
    const res = await generateVariants("products/42/ab.webp", await original(1600, 800), {
      ...opts,
      widths: [],
    });
    expect(res).toEqual({ key: "products/42/ab.webp", written: [], copied: [], failed: [] });
    expect(puts).toHaveLength(0);
  });
});

describe("deletePublicImages", () => {
  it("بيحذف الأصلية والنسختين", async () => {
    await deletePublicImages(["products/42/ab.webp"], "product image");
    expect(deletes).toEqual([
      "products/42/ab.webp",
      "products/42/ab-480.webp",
      "products/42/ab-960.webp",
    ]);
  });

  it("حذف فاشل ما بيوقف الباقي، وبينسجل بدون رمي", async () => {
    deleteFails.add("banners/ab-960.webp");
    await deletePublicImages(["banners/ab.webp", "categories/cd.webp"], "image");
    expect(deletes).toEqual([
      "banners/ab.webp",
      "banners/ab-960.webp",
      "banners/ab-1600.webp",
      "categories/cd.webp",
      "categories/cd-480.webp",
      "categories/cd-960.webp",
    ]);
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(errorLog).toHaveBeenCalledWith(
      "image delete failed",
      "banners/ab-960.webp",
      expect.any(Error),
    );
  });

  it("شعار ماركة أو مفتاح غريب ← الأصلية بس", async () => {
    await deletePublicImages(["brands/ab.webp", "products/42/odd.jpg"], "image");
    expect(deletes).toEqual(["brands/ab.webp", "products/42/odd.jpg"]);
  });
});
