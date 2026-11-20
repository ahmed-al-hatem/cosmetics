"use server";

import { updateTag } from "next/cache";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import type { ImportErrorCode } from "@/features/catalog/errors";
import type { ImportPlan, ImportProblem, ImportRowError } from "@/features/catalog/import";
import { revalidateAllPages } from "@/i18n/revalidate";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import {
  checkImport,
  importErrorFile,
  importTemplateFile,
  readImportFile,
  runImport,
} from "./import";

/**
 * استيراد Excel باللوحة (`/admin/products/import`): القالب، فحص الملف (بدون كتابة)، والاستيراد.
 * الملف بيتبعت مرتين (فحص ثم استيراد) — المتصفح محتفظ فيه، والسيرفر ما بيخزّن شي بينهم.
 */

type Codes = ImportErrorCode | AuthErrorCode | CommonErrorCode;

/** كم صف خطأ بيرجع للعرض بالصفحة — الكل بملف الأخطاء */
const ERRORS_SHOWN = 100;

const fileSchema = z.object({ file: z.instanceof(File) });
const runSchema = fileSchema.extend({ planHash: z.string().regex(/^[0-9a-f]{32}$/) });

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

export type ImportTemplateResult = ActionResult<{ file: string }, Codes>;

export async function downloadImportTemplateAction(): Promise<ImportTemplateResult> {
  try {
    await requireAdmin();
    return { ok: true, data: { file: toBase64(await importTemplateFile()) } };
  } catch (e) {
    return toActionResult<AuthErrorCode>(e);
  }
}

export type ImportCheck = {
  readyRows: number;
  errorRows: number;
  /** أول `ERRORS_SHOWN` صف */
  errors: ImportRowError[];
  summary: ImportPlan["summary"];
  planHash: string;
  /** ملف الأخطاء (xlsx، base64) — null إذا ما في أخطاء */
  errorFile: string | null;
};

export type CheckImportResult = ActionResult<ImportCheck, Codes>;

/** فحص الملف: الصفوف الجاهزة والصفوف اللي فيها أخطاء — ما بيكتب شي */
export async function checkProductImportAction(formData: FormData): Promise<CheckImportResult> {
  try {
    await requireAdmin();
    const parsed = fileSchema.safeParse({ file: formData.get("file") });
    if (!parsed.success) return toActionResult(parsed.error);

    const file = await readImportFile(parsed.data.file);
    const { plan, hash } = await checkImport(file);

    let errorFile: string | null = null;
    if (plan.errors.length) {
      const t = await getTranslations("admin.import");
      const describe = (p: ImportProblem) => t(`problems.${p.code}`, p.values ?? {});
      errorFile = toBase64(await importErrorFile(file, plan, describe, t("errorColumn")));
    }
    return {
      ok: true,
      data: {
        readyRows: plan.readyRows,
        errorRows: plan.errors.length,
        errors: plan.errors.slice(0, ERRORS_SHOWN),
        summary: plan.summary,
        planHash: hash,
        errorFile,
      },
    };
  } catch (e) {
    return toActionResult<ImportErrorCode | AuthErrorCode>(e);
  }
}

export type RunImportResult = ActionResult<
  { readyRows: number; summary: ImportPlan["summary"] },
  Codes
>;

/** الاستيراد — transaction واحدة؛ الخطة لازم تطابق الفحص (`planHash`) وإلا `IMPORT_CHANGED` */
export async function runProductImportAction(formData: FormData): Promise<RunImportResult> {
  let result: Awaited<ReturnType<typeof runImport>>;
  try {
    const admin = await requireAdmin();
    const parsed = runSchema.safeParse({
      file: formData.get("file"),
      planHash: formData.get("planHash"),
    });
    if (!parsed.success) return toActionResult(parsed.error);
    result = await runImport(
      admin.id,
      await readImportFile(parsed.data.file),
      parsed.data.planHash,
    );
  } catch (e) {
    return toActionResult<ImportErrorCode | AuthErrorCode>(e);
  }

  // المنتجات الجديدة مسودات (ما بتبيّن بالمتجر)؛ تعديل منتج موجود ممكن يغيّر أي صفحة متجر
  updateTag(tags.catalog);
  if (result.touchedExisting) revalidateAllPages();
  return { ok: true, data: { readyRows: result.readyRows, summary: result.summary } };
}
