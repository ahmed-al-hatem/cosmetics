import { describe, expect, it } from "vitest";
import { CART_MAX_QUANTITY } from "@/features/cart/constants";
import {
  initialVariantIndex,
  maxLineQuantity,
  planAdd,
  productJsonLd,
  stockLevel,
  type ProductDetail,
  type ProductVariantView,
} from "./product";

function variant(over: Partial<ProductVariantView> = {}): ProductVariantView {
  return {
    id: 1,
    label: null,
    sku: "SKU-1",
    priceTry: 594,
    priceUsdCents: 1188,
    compareAtUsdCents: null,
    compareAtTry: null,
    discountPercent: null,
    available: 5,
    stock: "in",
    ...over,
  };
}

function product(variants: ProductVariantView[]): ProductDetail {
  return {
    id: 7,
    slug: "سيروم",
    name: "سيروم فيتامين سي",
    description: "وصف",
    usage: null,
    ingredients: null,
    warnings: null,
    metaTitle: null,
    metaDescription: null,
    brand: "Brand",
    brandSlug: "brand",
    category: { id: 1, slug: "بشرة", name: "عناية بالبشرة" },
    parentCategory: null,
    images: [],
    variants,
    updatedAt: 0,
  };
}

describe("stockLevel", () => {
  it("out at zero or below, low up to the threshold, in above", () => {
    expect(stockLevel(0, 3)).toBe("out");
    expect(stockLevel(-1, 3)).toBe("out");
    expect(stockLevel(3, 3)).toBe("low");
    expect(stockLevel(1, 3)).toBe("low");
    expect(stockLevel(4, 3)).toBe("in");
  });
});

describe("initialVariantIndex", () => {
  it("picks the first available variant, else the first", () => {
    expect(initialVariantIndex([{ available: 0 }, { available: 2 }])).toBe(1);
    expect(initialVariantIndex([{ available: 0 }, { available: 0 }])).toBe(0);
  });
});

describe("maxLineQuantity / planAdd", () => {
  it("caps at stock and at the cart line limit", () => {
    expect(maxLineQuantity(3)).toBe(3);
    expect(maxLineQuantity(500)).toBe(CART_MAX_QUANTITY);
    expect(maxLineQuantity(0)).toBe(0);
  });

  it("adds within the limit", () => {
    expect(planAdd(1, 2, 5)).toEqual({ next: 3, capped: false });
  });

  it("caps at the available quantity, counting what is already in the cart", () => {
    expect(planAdd(4, 3, 5)).toEqual({ next: 5, capped: true });
    expect(planAdd(5, 1, 5)).toEqual({ next: 5, capped: true });
  });

  it("never lowers a line that is already above the current stock", () => {
    expect(planAdd(4, 1, 2)).toEqual({ next: 4, capped: true });
  });
});

describe("productJsonLd", () => {
  const url = "https://example.test/منتجات/سيروم";

  it("one variant → Offer in TRY with sku and availability", () => {
    const ld = productJsonLd(product([variant()]), { url, imageUrls: ["https://cdn/x.webp"] });
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "سيروم فيتامين سي",
      sku: "SKU-1",
      image: ["https://cdn/x.webp"],
      brand: { "@type": "Brand", name: "Brand" },
      offers: {
        "@type": "Offer",
        priceCurrency: "TRY",
        price: "594",
        availability: "https://schema.org/InStock",
        url,
      },
    });
  });

  it("out of stock → OutOfStock (the page stays 200)", () => {
    const ld = productJsonLd(product([variant({ available: 0, stock: "out" })]), {
      url,
      imageUrls: [],
    });
    expect(ld.offers).toMatchObject({ availability: "https://schema.org/OutOfStock" });
    expect(ld).not.toHaveProperty("image");
  });

  it("several variants → AggregateOffer with low/high price", () => {
    const ld = productJsonLd(
      product([
        variant({ id: 1, priceTry: 900, label: "50 مل", available: 0 }),
        variant({ id: 2, priceTry: 594, label: "30 مل", sku: "SKU-2" }),
      ]),
      { url, imageUrls: [] },
    );
    expect(ld).not.toHaveProperty("sku");
    expect(ld.offers).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: "594",
      highPrice: "900",
      offerCount: 2,
      availability: "https://schema.org/InStock",
    });
    expect((ld.offers as { offers: unknown[] }).offers).toHaveLength(2);
  });
});
