"use client";

import { useMemo } from "react";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { cn } from "@/utils/cn";

type ToastAction = { label: string; onClick: () => void };

/** مدة الـ toast العادي — DESIGN.md §7 */
export const TOAST_DURATION_MS = 5000;

function ToastView({
  id,
  message,
  action,
  tone,
  closeLabel,
}: {
  id: string | number;
  message: string;
  action?: ToastAction;
  tone: "neutral" | "error";
  closeLabel: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex min-h-12 w-full animate-rise items-center gap-2 rounded-lg ps-3.5 pe-1 text-sm text-white md:w-[360px]",
        tone === "error" ? "bg-error-foreground" : "bg-toast",
      )}
    >
      <span className="flex-1 py-3 leading-relaxed">{message}</span>
      {action && (
        <button
          type="button"
          className="h-11 shrink-0 cursor-pointer px-2.5 font-bold underline underline-offset-4"
          onClick={() => {
            action.onClick();
            toast.dismiss(id);
          }}
        >
          {action.label}
        </button>
      )}
      <button
        type="button"
        aria-label={closeLabel}
        className="flex size-11 shrink-0 cursor-pointer items-center justify-center"
        onClick={() => toast.dismiss(id)}
      >
        <XIcon className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * نتيجة إجراء عمله المستخدم (DESIGN.md §7).
 * - `show`: يختفي بعد 5 ثوانٍ، مع إجراء اختياري ("عرض السلة"، "تراجع").
 * - `error`: يبقى حتى يُغلق يدوياً، ومعه إجراء واضح ("إعادة المحاولة").
 * النص بصيغة اللي صار: "أُضيف المنتج للسلة."
 */
export function useToast() {
  const t = useTranslations("states.toast");
  const closeLabel = t("close");

  return useMemo(
    () => ({
      show: (message: string, action?: ToastAction) =>
        toast.custom(
          (id) => (
            <ToastView
              id={id}
              message={message}
              action={action}
              tone="neutral"
              closeLabel={closeLabel}
            />
          ),
          { duration: TOAST_DURATION_MS },
        ),
      error: (message: string, action?: ToastAction) =>
        toast.custom(
          (id) => (
            <ToastView
              id={id}
              message={message}
              action={action}
              tone="error"
              closeLabel={closeLabel}
            />
          ),
          { duration: Infinity },
        ),
    }),
    [closeLabel],
  );
}
