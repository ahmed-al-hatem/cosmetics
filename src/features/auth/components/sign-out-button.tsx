"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircleIcon, LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/**
 * تسجيل الخروج ← الرئيسية بتنقّل كامل (ما بيضل شي من اللوحة بكاش الـ router).
 * `icon`: زر دائري بدون نص (القائمة الجانبية باللوحة، على الأخضر) — الاسم بـ aria-label.
 */
export function SignOutButton({
  appearance = "button",
  className,
}: {
  appearance?: "button" | "icon";
  className?: string;
}) {
  const t = useTranslations("auth.signOut");
  const locale = useLocale();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    const { error } = await authClient.signOut();
    if (error) {
      setBusy(false);
      toast.error(t("failed"));
      return;
    }
    window.location.assign(getPathname({ href: "/", locale }));
  }

  if (appearance === "icon") {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={signOut}
        disabled={busy}
        aria-busy={busy || undefined}
        aria-label={busy ? t("submitting") : t("submit")}
        className={className}
      >
        {busy ? (
          <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
        ) : (
          <LogOutIcon className="rtl:-scale-x-100" strokeWidth={1.8} aria-hidden="true" />
        )}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="neutral"
      size="default"
      className={className}
      onClick={signOut}
      disabled={busy}
      aria-busy={busy || undefined}
    >
      {busy ? (
        <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
      ) : (
        <LogOutIcon className="rtl:-scale-x-100" strokeWidth={1.8} aria-hidden="true" />
      )}
      {busy ? t("submitting") : t("submit")}
    </Button>
  );
}
