"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircleIcon, LogOutIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

/** تسجيل الخروج ← الرئيسية بتنقّل كامل (ما بيضل شي من اللوحة بكاش الـ router) */
export function SignOutButton() {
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

  return (
    <Button
      type="button"
      variant="neutral"
      size="default"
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
