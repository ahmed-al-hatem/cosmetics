/**
 * أسماء الـ cache tags — مصدر واحد للي بيكتب الكاش (unstable_cache) واللي بيلغيه (updateTag/revalidateTag).
 */
export const tags = {
  product: (id: number | string) => `product:${id}`,
  category: (id: number | string) => `category:${id}`,
  settings: "settings",
  exchangeRate: "exchange-rate",
  catalog: "catalog",
} as const;
