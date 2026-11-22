"use client";

import { useTransition } from "react";
import { LoaderCircleIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { findClaimTerms, needsNotes, type AiCopyField } from "@/features/catalog/ai-copy";
import { generateProductCopyAction } from "@/features/catalog/server/ai-actions";

export type AiProductContext = {
  name: string;
  categoryId: number | null;
  brandId: number | null;
};

/**
 * زر المساعد تحت حقل بفورم المنتج + تنبيه الادعاءات العلاجية. نص الحقل الحالي = ملاحظات للمساعد
 * (مسودة بتتحسّن، أو مكونات بتتنسّق). النتيجة بتنحط بالحقل وبيضل قابل للتعديل، مع «تراجع» للنص القديم.
 * التنبيه بيشتغل على نص الحقل كيف ما انكتب (يدوي أو من المساعد).
 */
export function AiAssist({
  field,
  value,
  context,
  enabled,
  blockedTerms,
  onApply,
}: {
  field: AiCopyField;
  value: string;
  context: () => AiProductContext;
  /** المساعد مفعّل ومضبوط — بدونه الزر مخفي (التنبيه بيضل) */
  enabled: boolean;
  /** كلمات ممنوعة إضافية من لوحة المساعد */
  blockedTerms: readonly string[];
  onApply: (text: string) => void;
}) {
  const t = useTranslations("admin.product.extras.ai");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const claims = field === "ingredients" ? [] : findClaimTerms(value, blockedTerms);
  const hasNotes = value.trim().length > 0;
  const label = needsNotes(field) ? t("format") : hasNotes ? t("improve") : t("write");

  function run() {
    const ctx = context();
    startTransition(async () => {
      const previous = value;
      const result = await generateProductCopyAction({ field, notes: value, ...ctx });
      if (!result.ok) {
        // INVALID_INPUT هون = اسم المنتج فاضي غالباً — رسالة الحقل بتبيّن عند الحفظ
        toast.error(tErrors(result.code));
        return;
      }
      onApply(result.data.text);
      toast.show(t("done"), { label: t("undo"), onClick: () => onApply(previous) });
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      {enabled && (
        <Button
          type="button"
          variant="outline"
          size="default"
          className="self-start"
          disabled={pending || (needsNotes(field) && !hasNotes)}
          onClick={run}
        >
          {pending ? (
            <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
          ) : (
            <SparklesIcon strokeWidth={1.8} aria-hidden="true" />
          )}
          {pending ? t("working") : label}
        </Button>
      )}
      {claims.length > 0 && (
        <p role="status" className="flex items-start gap-1.5 text-[13px] text-warning-foreground">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t("claims", { terms: claims.join("، ") })}
        </p>
      )}
    </div>
  );
}
