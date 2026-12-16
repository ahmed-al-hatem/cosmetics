"use client";

import { useRef, useState } from "react";
import { StoreImage } from "@/components/store-image";
import { ImageIcon, Trash2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { AdminField } from "@/components/admin/admin-field";
import { Button } from "@/components/ui/button";
import { prepareProductImage } from "@/features/catalog/compress-product-image";
import type { ActionResult } from "@/utils/action-result";
import { cn } from "@/utils/cn";

export type UploadImageAction = (
  formData: FormData,
) => Promise<ActionResult<{ key: string; url: string }, string>>;

/**
 * حقل صورة وحدة بنوافذ اللوحة (صورة التصنيف، شعار الماركة): معاينة + «اختر / غيّر / إزالة».
 * الصورة بتتصغّر بالمتصفح وبترتفع لحظة اختيارها (`upload` = server action بيرجّع key + رابط)،
 * والفورم بيحفظ الـ key بس. صورة انرفعت وما انحفظت بتضل يتيمة على R2 (متل صور المنتجات).
 */
export function ImageUploadField({
  id,
  label,
  hint,
  error,
  value,
  initial,
  upload,
  onChange,
  onUploadingChange,
  fit = "cover",
}: {
  id: string;
  label: string;
  hint?: string;
  /** خطأ من الفورم (مترجم) */
  error?: string;
  /** الـ key الحالي بالفورم ("" = بدون صورة) */
  value: string;
  /** الصورة المحفوظة (للمعاينة قبل أي رفع) */
  initial: { key: string; url: string } | null;
  upload: UploadImageAction;
  onChange: (key: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  /** `contain` للشعارات (ما بتنقص أطرافها) */
  fit?: "cover" | "contain";
}) {
  const t = useTranslations("admin.imageField");
  const tErrors = useTranslations("errors");
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>(
    initial ? { [initial.key]: initial.url } : {},
  );
  const url = value ? (urls[value] ?? null) : null;

  function setBusy(busy: boolean) {
    setUploading(busy);
    onUploadingChange?.(busy);
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setUploadError(null);
    try {
      const prepared = await prepareProductImage(file);
      if (!prepared.ok) {
        setUploadError(
          prepared.code === "UNREADABLE" ? t("unreadable") : tErrors("IMAGE_TOO_LARGE"),
        );
        return;
      }
      const data = new FormData();
      data.set("file", prepared.file);
      const result = await upload(data);
      if (!result.ok) {
        setUploadError(tErrors(result.code as never));
        return;
      }
      setUrls((u) => ({ ...u, [result.data.key]: result.data.url }));
      onChange(result.data.key);
    } catch {
      setUploadError(tErrors("UNKNOWN"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <AdminField id={id} label={label} hint={hint} error={uploadError ?? error}>
      <div className="flex items-center gap-3">
        <span className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
          {url ? (
            <StoreImage
              src={url}
              alt=""
              fill
              sizes="80px"
              // النسخ بتنعمل بعد الرفع بثواني (after()) ← المعاينة من الأصلية (بدون 404 مضمون)
              unoptimized
              className={cn(fit === "contain" ? "object-contain p-1.5" : "object-cover")}
            />
          ) : (
            <ImageIcon className="absolute inset-0 m-auto size-6 text-faint" aria-hidden="true" />
          )}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            id={id}
            type="button"
            variant="outline"
            size="default"
            disabled={uploading}
            aria-busy={uploading || undefined}
            onClick={() => input.current?.click()}
          >
            <ImageIcon className="size-5" aria-hidden="true" />
            {uploading ? t("uploading") : url ? t("replace") : t("pick")}
          </Button>
          {value && (
            <Button
              type="button"
              variant="neutral"
              size="default"
              disabled={uploading}
              onClick={() => onChange("")}
            >
              <Trash2Icon className="size-5" aria-hidden="true" />
              {t("remove")}
            </Button>
          )}
        </div>
      </div>
    </AdminField>
  );
}
