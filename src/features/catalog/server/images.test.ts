import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { setStorage, type Bucket, type ObjectStorage } from "@/lib/storage";
import { PRODUCT_IMAGE_MAX_BYTES } from "@/features/catalog/constants";
import { processBrandLogo, processProductImage } from "./images";

// `after()` برا request بيرمي ← منجمّع الشغل اللي بالخلفية ومنستناه بـ flushAfter()
const pending = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock("next/server", () => ({
  after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)),
}));
const flushAfter = async () => {
  await Promise.all(pending.splice(0));
};

type Put = { bucket: Bucket; key: string; body: Uint8Array; contentType: string };
let puts: Put[];

beforeEach(() => {
  puts = [];
  const storage: ObjectStorage = {
    async put(bucket, key, body, contentType) {
      puts.push({ bucket, key, body, contentType });
    },
    async delete() {},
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
afterEach(async () => {
  await flushAfter(); // شغل الخلفية من اختبار ما بيوصل للي بعده
  setStorage(null);
});

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#c08080" } });

const code = (p: Promise<unknown>) =>
  p.then(
    () => "OK",
    (e: { code?: string }) => e.code,
  );

describe("processProductImage", () => {
  it("بيصغّر 4000×2000 لـ 1600×800 WebP على الـ bucket العام", async () => {
    const input = await solid(4000, 2000).jpeg().toBuffer();
    const res = await processProductImage(input, 42);

    expect(res).toMatchObject({ width: 1600, height: 800 });
    expect(res.storageKey).toMatch(/^products\/42\/[0-9a-f-]{36}\.webp$/);
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({
      bucket: "public",
      key: res.storageKey,
      contentType: "image/webp",
    });
    const meta = await sharp(puts[0]!.body).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 1600, height: 800 });
  });

  it("بعد الرد: النسخ 480 و 960 جنب الأصلية", async () => {
    const res = await processProductImage(await solid(4000, 2000).jpeg().toBuffer(), 42);
    await flushAfter();
    const base = res.storageKey.slice(0, -".webp".length);
    expect(puts.map((p) => p.key)).toEqual([
      res.storageKey,
      `${base}-480.webp`,
      `${base}-960.webp`,
    ]);
    const small = await sharp(puts[1]!.body).metadata();
    expect(small).toMatchObject({ format: "webp", width: 480, height: 240 });
  });

  it("شعار الماركة: الأصلية بس، بلا نسخ", async () => {
    const res = await processBrandLogo(await solid(800, 800).png().toBuffer());
    await flushAfter();
    expect(res.storageKey).toMatch(/^brands\/[0-9a-f-]{36}\.webp$/);
    expect(puts.map((p) => p.key)).toEqual([res.storageKey]);
  });

  it("ما بيكبّر صورة صغيرة", async () => {
    const res = await processProductImage(await solid(300, 200).png().toBuffer(), 1);
    expect(res).toMatchObject({ width: 300, height: 200 });
  });

  it("بيطبّق EXIF orientation=6 وبيشيل كل الـ EXIF والـ GPS", async () => {
    const input = await solid(200, 100)
      .jpeg()
      .withExif({
        IFD0: { Make: "TestCam" },
        IFD3: { GPSLatitudeRef: "N", GPSLatitude: "41/1 0/1 0/1" },
      })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const inMeta = await sharp(input).metadata();
    expect(inMeta.orientation).toBe(6);
    expect(inMeta.exif).toBeDefined();

    const res = await processProductImage(input, 7);
    expect(res).toMatchObject({ width: 100, height: 200 });

    const outMeta = await sharp(puts[0]!.body).metadata();
    expect(outMeta.exif).toBeUndefined();
    expect(outMeta.xmp).toBeUndefined();
    expect(outMeta.orientation).toBeUndefined();
  });

  it("بيرفض ملف نصي و PDF بدون ما يرفع شي", async () => {
    const text = new TextEncoder().encode("hello, not an image");
    const pdf = new TextEncoder().encode("%PDF-1.7\n...");
    expect(await code(processProductImage(text, 1))).toBe("IMAGE_TYPE_NOT_ALLOWED");
    expect(await code(processProductImage(pdf, 1))).toBe("IMAGE_TYPE_NOT_ALLOWED");
    expect(puts).toHaveLength(0);
  });

  it("فاضي، أكبر من 4MB، أو header صح ومحتوى تالف", async () => {
    expect(await code(processProductImage(new Uint8Array(), 1))).toBe("IMAGE_EMPTY");
    const big = new Uint8Array(PRODUCT_IMAGE_MAX_BYTES + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect(await code(processProductImage(big, 1))).toBe("IMAGE_TOO_LARGE");
    const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    expect(await code(processProductImage(broken, 1))).toBe("IMAGE_INVALID");
    expect(puts).toHaveLength(0);
  });
});
