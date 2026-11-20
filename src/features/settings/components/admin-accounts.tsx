"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/states/toast";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdminAccount } from "@/features/settings/server/admin-settings";
import { sendAdminPasswordResetAction } from "@/features/settings/server/actions";
import { formatRelative } from "@/utils/format";
import { Section } from "./settings-section";

/** حسابات الأدمن مع آخر دخول، ورابط إعادة تعيين كلمة السر للأدمن التاني (owner، 2026-11-20) */
export function AdminAccounts({
  admins,
  meId,
  now,
  emailConfigured,
}: {
  admins: AdminAccount[];
  meId: string;
  now: Date;
  emailConfigured: boolean;
}) {
  const t = useTranslations("admin.settings.admins");

  return (
    <Section title={t("title")} hint={t("hint")}>
      <ul className="flex flex-col">
        {admins.map((a) => {
          const me = a.id === meId;
          const initial = (a.name.trim() || a.email).charAt(0).toUpperCase();
          return (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-border py-2.5 first:border-t-0"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-primary-hover"
              >
                {initial}
              </span>
              <span className="flex min-w-0 flex-1 basis-40 flex-col">
                <span className="truncate font-bold" dir="auto">
                  {a.name}
                </span>
                <span dir="ltr" className="truncate text-start text-[13px] text-muted-foreground">
                  {a.email}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {a.lastSignInAt
                    ? t("lastSignIn", { when: formatRelative(a.lastSignInAt, now) })
                    : t("never")}
                </span>
              </span>
              {a.banned && <Badge className="bg-error text-error-foreground">{t("banned")}</Badge>}
              {me ? (
                <Badge className="bg-muted text-foreground-soft">{t("you")}</Badge>
              ) : (
                !a.banned && emailConfigured && <ResetPassword admin={a} />
              )}
            </li>
          );
        })}
      </ul>
      {!emailConfigured && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t("emailOff")}</p>
      )}
    </Section>
  );
}

function ResetPassword({ admin }: { admin: AdminAccount }) {
  const t = useTranslations("admin.settings.admins");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const name = `⁨${admin.name}⁩`;

  function confirm() {
    startTransition(async () => {
      try {
        const result = await sendAdminPasswordResetAction({ userId: admin.id });
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(t("resetSent", { name }));
        setOpen(false);
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-11 px-1 font-bold"
        onClick={() => setOpen(true)}
      >
        {t("reset")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("resetDialog.title", { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("resetDialog.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("resetDialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={confirm}
          >
            {t("resetDialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
