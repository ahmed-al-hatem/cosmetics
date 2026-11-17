"use client";

import { CopyIcon } from "lucide-react";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";

/**
 * زر نسخ (IBAN، رقم الحساب، رقم التتبع، رابط الطلب) + toast بالنتيجة.
 * `label` بدون `children` ← زر أيقونة دائري (44px) والنص لقارئ الشاشة.
 */
export function CopyButton({
  value,
  label,
  copiedMessage,
  failedMessage,
  children,
  className,
}: {
  value: string;
  label: string;
  copiedMessage: string;
  failedMessage: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.show(copiedMessage);
    } catch {
      toast.error(failedMessage);
    }
  }

  if (children) {
    return (
      <Button type="button" variant="outline" size="default" className={className} onClick={copy}>
        {children}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      className={className ?? "-my-2 text-link hover:text-link-hover"}
      onClick={copy}
    >
      <CopyIcon strokeWidth={1.8} aria-hidden="true" />
    </Button>
  );
}
