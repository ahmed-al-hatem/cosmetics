"use server";

import { after } from "next/server";
import { updateTag } from "next/cache";
import { z } from "zod";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import type { ImageErrorCode, ProductErrorCode } from "@/features/catalog/errors";
import {
  productFeaturedSchema,
  productFormSchema,
  productStatusSchema,
  type ProductImageInput,
} from "@/features/catalog/schemas";
import { revalidateLocalePath } from "@/i18n/revalidate";
import { publicUrl } from "@/lib/storage";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { processProductImage } from "./images";
import {
  deleteProductImages,
  saveProduct,
  storefrontPaths,
  updateProductFlags,
  type ProductChange,
} from "./product-write";

/**
 * أكشنات المنتجات باللوحة. كل واحد: `requireAdmin()` أول شي (قبل Zod)، بعدين الكتابة، وبعد النجاح
 * `updateTag(tags.catalog)` (كل قراءات الكتالوج المكاشة) + `revalidateLocalePath` لكل صفحة متجر
 * بتعرض المنتج — فالمنتج المنشور بيبيّن بدون redeploy، والمؤرشف بيرجع 404.
 */

async function revalidateStorefront(change: ProductChange) {
  updateTag(tags.catalog);
  for (const path of await storefrontPaths(change)) revalidateLocalePath(path);
}

type Codes = ProductErrorCode | AuthErrorCode | CommonErrorCode;

export type SaveProductResult = ActionResult<{ id: number; status: "draft" | "active" }, Codes>;

/** حفظ كمسودة أو نشر (`intent`) — إنشاء أو تعديل حسب `id` */
export async function saveProductAction(raw: unknown): Promise<SaveProductResult> {
  let result: Awaited<ReturnType<typeof saveProduct>>;
  try {
    const admin = await requireAdmin();
    const parsed = productFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await saveProduct(admin.id, parsed.data);
  } catch (e) {
    return toActionResult<ProductErrorCode | AuthErrorCode>(e);
  }

  if (result.removedImageKeys.length) {
    after(() => deleteProductImages(result.removedImageKeys));
  }
  await revalidateStorefront(result.change);
  return { ok: true, data: { id: result.change.productId, status: result.status } };
}

export type UploadProductImageResult = ActionResult<
  ProductImageInput & { url: string },
  ImageErrorCode | AuthErrorCode | CommonErrorCode
>;

const uploadSchema = z.object({
  productId: z.coerce.number().int().positive().nullable(),
  file: z.instanceof(File),
});

/**
 * صورة واحدة لحظة اختيارها (الواجهة بتصغّرها قبل، والسيرفر بيعيد المعالجة: WebP بدون EXIF).
 * FormData: `file`، و `productId` (فاضي لمنتج جديد ← `products/new/…`). الصورة ما بتنربط بالمنتج
 * إلا بالحفظ (`saveProductAction`).
 */
export async function uploadProductImageAction(
  formData: FormData,
): Promise<UploadProductImageResult> {
  try {
    await requireAdmin();
    const rawId = formData.get("productId");
    const parsed = uploadSchema.safeParse({
      productId: rawId === null || rawId === "" ? null : rawId,
      file: formData.get("file"),
    });
    if (!parsed.success) return toActionResult(parsed.error);

    const bytes = new Uint8Array(await parsed.data.file.arrayBuffer());
    const image = await processProductImage(bytes, parsed.data.productId);
    return { ok: true, data: { ...image, url: publicUrl(image.storageKey) } };
  } catch (e) {
    return toActionResult<ImageErrorCode | AuthErrorCode>(e);
  }
}

export type ProductFlagResult = ActionResult<void, Codes>;

/** نجمة «مميز» بالقائمة (الرئيسية بتعرض المميزة) */
export async function setProductFeaturedAction(raw: unknown): Promise<ProductFlagResult> {
  let change: ProductChange;
  try {
    await requireAdmin();
    const parsed = productFeaturedSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    change = await updateProductFlags(parsed.data.productId, { isFeatured: parsed.data.featured });
  } catch (e) {
    return toActionResult<ProductErrorCode | AuthErrorCode>(e);
  }
  await revalidateStorefront(change);
  return { ok: true, data: undefined };
}

/** أرشفة (المنتج بيختفي وصفحته 404 — مش حذف) أو إرجاع المؤرشف كمسودة */
export async function setProductStatusAction(raw: unknown): Promise<ProductFlagResult> {
  let change: ProductChange;
  try {
    await requireAdmin();
    const parsed = productStatusSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    change = await updateProductFlags(parsed.data.productId, { status: parsed.data.status });
  } catch (e) {
    return toActionResult<ProductErrorCode | AuthErrorCode>(e);
  }
  await revalidateStorefront(change);
  return { ok: true, data: undefined };
}
