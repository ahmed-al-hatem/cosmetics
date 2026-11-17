import type { MetadataRoute } from "next";
import { buildSitemap } from "@/features/catalog/server/sitemap";

// ISR — بيتجدّد مع الكتالوج (tag `catalog`) أو كل ساعة
export const revalidate = 3600;

export default function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap();
}
