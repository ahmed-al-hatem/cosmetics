import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

/** حقل نص متعدد الأسطر بنفس شكل `Input` */
export const TEXTAREA =
  "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5 text-base leading-relaxed text-foreground transition-colors placeholder:text-faint focus-visible:border-ring aria-invalid:border-destructive";

/** حقل بفورمات اللوحة الصغيرة (نوافذ التصنيف والماركة): عنوان، ملاحظة، خطأ */
export function AdminField({
  id,
  label,
  hint,
  hintTone,
  error,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  hintTone?: "warning";
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p
          className={cn(
            "text-[13px] leading-relaxed",
            hintTone === "warning" ? "text-warning-foreground" : "text-muted-foreground",
          )}
        >
          {hint}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-error-foreground">
          {error}
        </p>
      )}
    </div>
  );
}
