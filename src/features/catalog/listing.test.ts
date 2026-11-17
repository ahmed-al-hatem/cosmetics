import { describe, expect, it } from "vitest";
import { applyListing, discountPercent, type ListProduct } from "./listing";

function product(id: number, priceTry: number, opts: Partial<ListProduct> = {}): ListProduct {
  return {
    id,
    slug: `p-${id}`,
    name: `p ${id}`,
    categoryName: "c",
    image: null,
    priceTry,
    priceUsdCents: priceTry * 2,
    compareAtUsdCents: null,
    compareAtTry: null,
    discountPercent: null,
    priceFrom: false,
    variantId: id,
    inStock: true,
    createdAt: id * 1000,
    ...opts,
  };
}

const products = [
  product(1, 300),
  product(2, 100, { inStock: false }),
  product(3, 200),
  product(4, 100),
];

const ids = (r: { items: ListProduct[] }) => r.items.map((p) => p.id);

describe("applyListing", () => {
  it("sorts newest first by default", () => {
    expect(ids(applyListing(products, { sort: "new", inStock: false, page: 1 }))).toEqual([
      4, 3, 2, 1,
    ]);
  });

  it("sorts by price both ways, ties broken by newest", () => {
    expect(ids(applyListing(products, { sort: "price-asc", inStock: false, page: 1 }))).toEqual([
      4, 2, 3, 1,
    ]);
    expect(ids(applyListing(products, { sort: "price-desc", inStock: false, page: 1 }))).toEqual([
      1, 3, 4, 2,
    ]);
  });

  it("keeps the server's order for relevance (search results)", () => {
    expect(ids(applyListing(products, { sort: "relevance", inStock: false, page: 1 }))).toEqual([
      1, 2, 3, 4,
    ]);
    expect(ids(applyListing(products, { sort: "relevance", inStock: true, page: 1 }))).toEqual([
      1, 3, 4,
    ]);
  });

  it("filters to in-stock products and counts what is left", () => {
    const r = applyListing(products, { sort: "new", inStock: true, page: 1 });
    expect(ids(r)).toEqual([4, 3, 1]);
    expect(r.total).toBe(3);
  });

  it("paginates and clamps an out-of-range page", () => {
    const state = { sort: "new" as const, inStock: false };
    expect(applyListing(products, { ...state, page: 2 }, 3)).toMatchObject({
      page: 2,
      pageCount: 2,
      total: 4,
    });
    expect(ids(applyListing(products, { ...state, page: 2 }, 3))).toEqual([1]);
    expect(applyListing(products, { ...state, page: 9 }, 3).page).toBe(2);
    expect(applyListing(products, { ...state, page: 0 }, 3).page).toBe(1);
  });

  it("returns one empty page for no products", () => {
    expect(applyListing([], { sort: "new", inStock: true, page: 3 })).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageCount: 1,
    });
  });

  it("does not mutate the input", () => {
    const input = [...products];
    applyListing(input, { sort: "price-asc", inStock: false, page: 1 });
    expect(input).toEqual(products);
  });
});

describe("discountPercent", () => {
  it("rounds the discount", () => {
    expect(discountPercent(850, 1000)).toBe(15);
    expect(discountPercent(667, 1000)).toBe(33);
  });

  it("is null without a higher compare-at price", () => {
    expect(discountPercent(1000, null)).toBeNull();
    expect(discountPercent(1000, 1000)).toBeNull();
    expect(discountPercent(1000, 900)).toBeNull();
    expect(discountPercent(1000, 1001)).toBeNull(); // 0.1% ← 0
  });
});
