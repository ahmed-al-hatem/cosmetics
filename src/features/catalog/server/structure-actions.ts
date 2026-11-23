"use server";

import { updateTag } from "next/cache";
import { after } from "next/server";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import type { BrandErrorCode, CategoryErrorCode, ImageErrorCode } from "@/features/catalog/errors";
import {
  brandDeleteSchema,
  brandFormSchema,
  categoryActiveSchema,
  categoryFormSchema,
  categoryMoveSchema,
} from "@/features/catalog/schemas";
import { revalidateLocalePath } from "@/i18n/revalidate";
import { getStorage, publicUrl } from "@/lib/storage";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { processBrandLogo, processCategoryImage } from "./images";
import { deleteBrand, moveCategory, saveBrand, saveCategory, setCategoryActive } from "./structure";

/**
 * أكشنات التصنيفات والماركات باللوحة. `requireAdmin()` أول شي (قبل Zod)، وبعد النجاح
 * `updateTag(tags.catalog)` (الشجرة والقوائم وصفحات المنتجات المكاشة) + `revalidateLocalePath` لكل
 * صفحة تصنيف/ماركة تأثرت — القديمة (slug قديم ← 404) والجديدة.
 */

function revalidateStorefront(paths: `/${string}`[]) {
  updateTag(tags.catalog);
  for (const path of paths) revalidateLocalePath(path);
}

type CategoryCodes = CategoryErrorCode | AuthErrorCode | CommonErrorCode;
type BrandCodes = BrandErrorCode | AuthErrorCode | CommonErrorCode;

export type SaveCategoryResult = ActionResult<{ id: number }, CategoryCodes>;
export type CategoryResult = ActionResult<void, CategoryCodes>;
export type SaveBrandResult = ActionResult<{ id: number }, BrandCodes>;
export type BrandResult = ActionResult<void, BrandCodes>;
/** صورة انشالت من الـ DB ← تنحذف من R2 بعد ما يوصل الرد (فشلها بيضل بالسجل بس) */
function deleteLaterFromR2(key: string | null, label: string) {
  if (!key) return;
  after(() =>
    getStorage()
      .delete("public", key)
      .catch((e) => console.error(`${label} delete failed`, e)),
  );
}

export type UploadCategoryImageResult = ActionResult<
  { key: string; url: string },
  ImageErrorCode | AuthErrorCode | CommonErrorCode
>;

/**
 * صورة التصنيف لحظة اختيارها (الواجهة بتصغّرها قبل) ← `categories/<uuid>.webp`. ما بتنربط بالتصنيف
 * إلا بالحفظ؛ صورة ما انحفظت بتضل يتيمة (متل صور البانر والمنتجات).
 */
export async function uploadCategoryImageAction(
  formData: FormData,
): Promise<UploadCategoryImageResult> {
  try {
    await requireAdmin();
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, code: "INVALID_INPUT" };
    const image = await processCategoryImage(new Uint8Array(await file.arrayBuffer()));
    return { ok: true, data: { key: image.storageKey, url: publicUrl(image.storageKey) } };
  } catch (e) {
    return toActionResult<ImageErrorCode | AuthErrorCode>(e);
  }
}

export async function saveCategoryAction(raw: unknown): Promise<SaveCategoryResult> {
  let result: Awaited<ReturnType<typeof saveCategory>>;
  try {
    await requireAdmin();
    const parsed = categoryFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await saveCategory(parsed.data);
  } catch (e) {
    return toActionResult<CategoryErrorCode | AuthErrorCode>(e);
  }
  revalidateStorefront(result.paths);
  deleteLaterFromR2(result.removedImageKey, "category image");
  return { ok: true, data: { id: result.categoryId } };
}

export async function moveCategoryAction(raw: unknown): Promise<CategoryResult> {
  let result: Awaited<ReturnType<typeof moveCategory>>;
  try {
    await requireAdmin();
    const parsed = categoryMoveSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await moveCategory(parsed.data.categoryId, parsed.data.direction);
  } catch (e) {
    return toActionResult<CategoryErrorCode | AuthErrorCode>(e);
  }
  revalidateStorefront(result.paths);
  return { ok: true, data: undefined };
}

export async function setCategoryActiveAction(raw: unknown): Promise<CategoryResult> {
  let result: Awaited<ReturnType<typeof setCategoryActive>>;
  try {
    await requireAdmin();
    const parsed = categoryActiveSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await setCategoryActive(parsed.data.categoryId, parsed.data.active);
  } catch (e) {
    return toActionResult<CategoryErrorCode | AuthErrorCode>(e);
  }
  revalidateStorefront(result.paths);
  return { ok: true, data: undefined };
}

/** شعار الماركة لحظة اختياره ← `brands/<uuid>.webp`. ما بينربط إلا بحفظ الماركة (غير هيك يتيم) */
export async function uploadBrandLogoAction(
  formData: FormData,
): Promise<UploadCategoryImageResult> {
  try {
    await requireAdmin();
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, code: "INVALID_INPUT" };
    const image = await processBrandLogo(new Uint8Array(await file.arrayBuffer()));
    return { ok: true, data: { key: image.storageKey, url: publicUrl(image.storageKey) } };
  } catch (e) {
    return toActionResult<ImageErrorCode | AuthErrorCode>(e);
  }
}

export async function saveBrandAction(raw: unknown): Promise<SaveBrandResult> {
  let result: Awaited<ReturnType<typeof saveBrand>>;
  try {
    await requireAdmin();
    const parsed = brandFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await saveBrand(parsed.data);
  } catch (e) {
    return toActionResult<BrandErrorCode | AuthErrorCode>(e);
  }
  revalidateStorefront(result.paths);
  deleteLaterFromR2(result.removedLogoKey, "brand logo");
  return { ok: true, data: { id: result.brandId } };
}

export async function deleteBrandAction(raw: unknown): Promise<BrandResult> {
  let result: Awaited<ReturnType<typeof deleteBrand>>;
  try {
    await requireAdmin();
    const parsed = brandDeleteSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await deleteBrand(parsed.data.brandId);
  } catch (e) {
    return toActionResult<BrandErrorCode | AuthErrorCode>(e);
  }
  revalidateStorefront(result.paths);
  deleteLaterFromR2(result.removedLogoKey, "brand logo");
  return { ok: true, data: undefined };
}
