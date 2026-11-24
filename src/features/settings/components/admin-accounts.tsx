"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { AdminField } from "@/components/admin/admin-field";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  addAdminSchema,
  type AddAdminFormInput,
  type AddAdminInput,
} from "@/features/settings/schemas";
import type { AdminAccount } from "@/features/settings/server/admin-settings";
import { addAdminAction, sendAdminPasswordResetAction } from "@/features/settings/server/actions";
import { useRouter } from "@/i18n/navigation";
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
  const [adding, setAdding] = useState(false);

  return (
    <Section
      title={t("title")}
      hint={t("hint")}
      aside={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-11 shrink-0"
          onClick={() => setAdding(true)}
        >
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("add")}
        </Button>
      }
    >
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
      {adding && <AddAdminDialog onClose={() => setAdding(false)} />}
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

/** إضافة أدمن بإيميل حساب موجود (owner، 2026-11-24) */
function AddAdminDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("admin.settings.admins");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const { register, handleSubmit, getValues, setError, formState } = useForm<
    AddAdminFormInput,
    unknown,
    AddAdminInput
  >({ resolver: zodResolver(addAdminSchema), defaultValues: { email: "" } });
  const e = formState.errors;
  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  async function onSubmit() {
    try {
      const result = await addAdminAction(getValues());
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          setError(path as FieldPath<AddAdminFormInput>, { message });
        }
        if (!result.fieldErrors) setError("email", { message: tErrors(result.code as never) });
        return;
      }
      toast.show(t("added", { name: `⁨${result.data.name}⁩` }));
      onClose();
      router.refresh();
    } catch {
      setError("root", { message: tErrors("UNKNOWN") });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("addDialog.close")}>
        <DialogHeader>
          <DialogTitle className="pe-10">{t("addDialog.title")}</DialogTitle>
          <DialogDescription>{t("addDialog.body")}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <AdminField id="admin-email" label={t("addDialog.email")} error={msg(e.email?.message)}>
            <Input
              id="admin-email"
              type="email"
              dir="ltr"
              inputMode="email"
              autoComplete="off"
              placeholder="name@example.com"
              className="h-12"
              aria-invalid={!!e.email || undefined}
              {...register("email")}
            />
          </AdminField>
          <p className="rounded-xl bg-warning px-3 py-2.5 text-[13px] leading-relaxed text-warning-foreground">
            {t("addDialog.warning")}
          </p>
          {e.root?.message && (
            <p role="alert" className="text-sm text-error-foreground">
              {e.root.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="neutral" size="default" onClick={onClose}>
              {t("addDialog.cancel")}
            </Button>
            <Button
              type="submit"
              size="default"
              disabled={formState.isSubmitting}
              aria-busy={formState.isSubmitting || undefined}
            >
              {t("addDialog.confirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
