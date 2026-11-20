"use client";

import { useId, type ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";

/**
 * حقل فورمات الحساب: تسمية فوق، وصف أو خطأ تحت مربوطين بـ aria-describedby (DESIGN.md §Input).
 * الخطأ: نص Zod العربي، أو مفتاح مخصص من `validation.*` (password_mismatch…).
 */
export function AuthField({
  label,
  hint,
  error,
  ...input
}: { label: string; hint?: string; error?: string } & ComponentProps<typeof Input>) {
  const tv = useTranslations("validation");
  const id = useId();
  const message = error && tv.has(error as never) ? tv(error as never) : error;
  const describedBy = message ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={message ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
      {message ? (
        <p id={`${id}-error`} className="text-caption text-destructive">
          {message}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-caption text-muted-foreground">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
