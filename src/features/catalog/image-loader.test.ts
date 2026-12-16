import { describe, expect, it } from "vitest";
import { IMAGE_DEVICE_SIZES } from "@/config/images";
import imageLoader, { hasVariants, shouldUseOriginal, storageKeyFromSrc } from "./image-loader";
import { VARIANT_WIDTHS } from "./image-variants";

const ORIGIN = "https://pub-abc.r2.dev";
const load = (key: string, width: number) =>
  imageLoader({ src: `${ORIGIN}/${key}`, width, quality: 75 });

describe("imageLoader", () => {
  it("منتجات وتصنيفات: 480 ← ‎-480، 960 ← ‎-960، 1600 ← الأصلية", () => {
    for (const key of ["products/42/ab.webp", "categories/ab.webp"]) {
      const base = key.slice(0, -".webp".length);
      expect(load(key, 480)).toBe(`${ORIGIN}/${base}-480.webp`);
      expect(load(key, 960)).toBe(`${ORIGIN}/${base}-960.webp`);
      expect(load(key, 1600)).toBe(`${ORIGIN}/${key}`);
    }
  });

  it("بانرات: 480 و 960 ← ‎-960، 1600 ← ‎-1600", () => {
    expect(load("banners/ab.webp", 480)).toBe(`${ORIGIN}/banners/ab-960.webp`);
    expect(load("banners/ab.webp", 960)).toBe(`${ORIGIN}/banners/ab-960.webp`);
    expect(load("banners/ab.webp", 1600)).toBe(`${ORIGIN}/banners/ab-1600.webp`);
  });

  it("أصغر نسخة ≥ المطلوب لعروض بين النسخ", () => {
    expect(load("products/42/ab.webp", 100)).toBe(`${ORIGIN}/products/42/ab-480.webp`);
    expect(load("products/42/ab.webp", 481)).toBe(`${ORIGIN}/products/42/ab-960.webp`);
    expect(load("products/42/ab.webp", 961)).toBe(`${ORIGIN}/products/42/ab.webp`);
  });

  it("شعارات الماركات والبادئات المش معروفة ← الأصلية", () => {
    expect(load("brands/ab.webp", 480)).toBe(`${ORIGIN}/brands/ab.webp`);
    expect(load("other/ab.webp", 480)).toBe(`${ORIGIN}/other/ab.webp`);
  });

  it("مصادر بدون نسخ بترجع متل ما هي وما بترمي خطأ", () => {
    for (const src of [
      "/icons/logo.webp",
      "data:image/webp;base64,AAAA",
      "blob:https://shop.test/1234",
      `${ORIGIN}/products/42/ab.png`,
      `${ORIGIN}/products/42/ab`,
      `${ORIGIN}/.webp`,
      "",
      "https://",
    ]) {
      expect(imageLoader({ src, width: 480 })).toBe(src);
    }
  });

  it("بيحافظ على الـ origin والـ query، وبيغيّر الـ pathname بس", () => {
    expect(
      imageLoader({ src: "https://cdn.shop.test:8443/products/42/ab.webp?v=2", width: 480 }),
    ).toBe("https://cdn.shop.test:8443/products/42/ab-480.webp?v=2");
  });

  it("المفاتيح المتداخلة بتحافظ على مسارها", () => {
    expect(load("products/new/9f1c.webp", 480)).toBe(`${ORIGIN}/products/new/9f1c-480.webp`);
  });

  it("R2_PUBLIC_URL مع مسار ← النوع ما بينعرف ← الأصلية (آمن)", () => {
    const src = `${ORIGIN}/prefix/products/42/ab.webp`;
    expect(imageLoader({ src, width: 480 })).toBe(src);
    expect(hasVariants(src)).toBe(false);
  });
});

describe("storageKeyFromSrc و hasVariants", () => {
  it("بيطلع المفتاح من رابط R2", () => {
    expect(storageKeyFromSrc(`${ORIGIN}/products/42/ab.webp`)).toBe("products/42/ab.webp");
    expect(storageKeyFromSrc("/products/42/ab.webp")).toBeNull();
    expect(storageKeyFromSrc(`${ORIGIN}/products/42/ab.jpg`)).toBeNull();
  });

  it("true للمنتجات والتصنيفات والبانرات بس", () => {
    expect(hasVariants(`${ORIGIN}/products/42/ab.webp`)).toBe(true);
    expect(hasVariants(`${ORIGIN}/categories/ab.webp`)).toBe(true);
    expect(hasVariants(`${ORIGIN}/banners/ab.webp`)).toBe(true);
    expect(hasVariants(`${ORIGIN}/brands/ab.webp`)).toBe(false);
    expect(hasVariants("blob:https://shop.test/1234")).toBe(false);
  });
});

describe("shouldUseOriginal", () => {
  const product = `${ORIGIN}/products/42/ab.webp`;

  it("صورة إلها نسخ وما فشلت ← النسخ", () => {
    expect(shouldUseOriginal({ src: product, failedSrc: null })).toBe(false);
  });

  it("بدون نسخ (شعار ماركة) ← الأصلية", () => {
    expect(shouldUseOriginal({ src: `${ORIGIN}/brands/ab.webp`, failedSrc: null })).toBe(true);
  });

  it("unoptimized صريح ← الأصلية", () => {
    expect(shouldUseOriginal({ src: product, unoptimized: true, failedSrc: null })).toBe(true);
  });

  it("نسخة هالـ src فشلت ← الأصلية", () => {
    expect(shouldUseOriginal({ src: product, failedSrc: product })).toBe(true);
  });

  it("src جديد بعد فشل صورة تانية ← بيرجع يجرّب النسخ", () => {
    expect(shouldUseOriginal({ src: `${ORIGIN}/products/42/cd.webp`, failedSrc: product })).toBe(
      false,
    );
  });
});

describe("deviceSizes بالـ config", () => {
  it("= عروض كل النسخ مرتبة وبدون تكرار (ما بتنحرف عن VARIANT_WIDTHS)", () => {
    const union = [...new Set(Object.values(VARIANT_WIDTHS).flat())].sort((a, b) => a - b);
    expect(IMAGE_DEVICE_SIZES).toEqual(union);
  });
});
