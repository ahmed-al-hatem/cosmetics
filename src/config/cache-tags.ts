/**
 * أسماء الـ cache tags — مصدر واحد للي بيكتب الكاش (unstable_cache) واللي بيلغيه (updateTag/revalidateTag).
 */
export const tags = {
  product: (id: number | string) => `product:${id}`,
  category: (id: number | string) => `category:${id}`,
  settings: "settings",
  exchangeRate: "exchange-rate",
  catalog: "catalog",
  /** إعدادات المساعد الذكي (`settings.ai`) — منفصل عن `settings` حتى الحفظ ما يجدّد صفحات المتجر */
  aiSettings: "ai-settings",
  /** صفحات المحتوى (`content_pages`): الصفحات القانونية وصفحات المالك، روابط الفوتر والـ sitemap */
  contentPages: "content-pages",
} as const;
