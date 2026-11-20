"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { AdminField, TEXTAREA } from "@/components/admin/admin-field";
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
import { Checkbox } from "@/components/ui/checkbox";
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
  bankAccountSchema,
  type BankAccountFormInput,
  type BankAccountInput,
} from "@/features/settings/schemas";
import type { AdminBankAccount } from "@/features/settings/server/admin-settings";
import { deleteBankAccountAction, saveBankAccountAction } from "@/features/settings/server/actions";
import { useRouter } from "@/i18n/navigation";
import { formatIban } from "@/utils/format";
import { Section } from "./settings-section";

const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring aria-invalid:border-destructive";

type Editing = { kind: "new" } | { kind: "edit"; account: AdminBankAccount };

/** الحسابات البنكية (أكتر من حساب — owner، 2026-11-20). بتنحفظ فوراً، مش مع شريط الحفظ */
export function AdminBankAccounts({ accounts }: { accounts: AdminBankAccount[] }) {
  const t = useTranslations("admin.settings.bank");
  const [editing, setEditing] = useState<Editing | null>(null);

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
          onClick={() => setEditing({ kind: "new" })}
        >
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("add")}
        </Button>
      }
    >
      {accounts.length === 0 ? (
        <p className="rounded-xl bg-warning px-3 py-2.5 text-[13px] leading-relaxed text-warning-foreground">
          {t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col">
          {accounts.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2.5 first:border-t-0"
            >
              <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold" dir="auto">
                    {a.bankName}
                  </span>
                  <Badge className="bg-muted text-foreground-soft">{a.currency}</Badge>
                  {!a.isActive && (
                    <Badge className="bg-warning text-warning-foreground">{t("inactive")}</Badge>
                  )}
                </span>
                <span className="text-sm" dir="auto">
                  {a.accountHolder}
                </span>
                {(a.iban || a.accountNumber) && (
                  <span dir="ltr" className="text-start text-sm text-muted-foreground tabular-nums">
                    {a.iban ? formatIban(a.iban) : a.accountNumber}
                  </span>
                )}
              </div>
              <div className="-ms-1 flex items-center gap-x-4">
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-11 px-1 font-bold"
                  onClick={() => setEditing({ kind: "edit", account: a })}
                >
                  {t("edit")}
                </Button>
                <DeleteAccount account={a} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <BankDialog
          key={editing.kind === "edit" ? editing.account.id : "new"}
          account={editing.kind === "edit" ? editing.account : null}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  );
}

function DeleteAccount({ account }: { account: AdminBankAccount }) {
  const t = useTranslations("admin.settings.bank");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      try {
        const result = await deleteBankAccountAction({ id: account.id });
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(t("deleted"));
        setOpen(false);
        router.refresh();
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
        className="h-11 px-1 font-bold text-destructive hover:text-error-foreground"
        onClick={() => setOpen(true)}
      >
        {t("delete")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("deleteDialog.title", { name: `⁨${account.bankName}⁩` })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("deleteDialog.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("deleteDialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={confirm}
          >
            {t("deleteDialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function BankDialog({
  account,
  onClose,
}: {
  account: AdminBankAccount | null;
  onClose: () => void;
}) {
  const t = useTranslations("admin.settings.bank");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const { register, handleSubmit, getValues, setError, setValue, control, formState } = useForm<
    BankAccountFormInput,
    unknown,
    BankAccountInput
  >({
    resolver: zodResolver(bankAccountSchema),
    defaultValues: {
      id: account?.id,
      bankName: account?.bankName ?? "",
      accountHolder: account?.accountHolder ?? "",
      iban: account?.iban ? formatIban(account.iban) : "",
      accountNumber: account?.accountNumber ?? "",
      currency: (account?.currency as BankAccountFormInput["currency"]) ?? "TRY",
      instructions: account?.instructions ?? "",
      isActive: account?.isActive ?? true,
    },
  });
  const isActive = useWatch({ control, name: "isActive" });
  const e = formState.errors;
  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  async function onSubmit() {
    try {
      const result = await saveBankAccountAction(getValues());
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          setError(path as FieldPath<BankAccountFormInput>, { message });
        }
        if (!result.fieldErrors) setError("root", { message: tErrors(result.code as never) });
        return;
      }
      toast.show(account ? t("saved") : t("created"));
      onClose();
      router.refresh();
    } catch {
      setError("root", { message: tErrors("UNKNOWN") });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("form.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pe-10">
            {account ? t("form.editTitle") : t("form.newTitle")}
          </DialogTitle>
          <DialogDescription>{t("form.description")}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <AdminField id="bk-bank" label={t("form.bankName")} error={msg(e.bankName?.message)}>
            <Input
              id="bk-bank"
              dir="auto"
              autoComplete="off"
              className="h-12"
              aria-invalid={!!e.bankName || undefined}
              {...register("bankName")}
            />
          </AdminField>
          <AdminField id="bk-holder" label={t("form.holder")} error={msg(e.accountHolder?.message)}>
            <Input
              id="bk-holder"
              dir="auto"
              autoComplete="off"
              placeholder={t("form.holderPlaceholder")}
              className="h-12"
              aria-invalid={!!e.accountHolder || undefined}
              {...register("accountHolder")}
            />
          </AdminField>
          <AdminField id="bk-iban" label={t("form.iban")} error={msg(e.iban?.message)}>
            <Input
              id="bk-iban"
              dir="ltr"
              autoComplete="off"
              placeholder="TR00 0000 0000 0000 0000 0000 00"
              className="h-12"
              aria-invalid={!!e.iban || undefined}
              {...register("iban")}
            />
          </AdminField>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <AdminField
              id="bk-number"
              label={t("form.accountNumber")}
              error={msg(e.accountNumber?.message)}
            >
              <Input
                id="bk-number"
                dir="ltr"
                autoComplete="off"
                className="h-12"
                {...register("accountNumber")}
              />
            </AdminField>
            <AdminField id="bk-cur" label={t("form.currency")}>
              <select id="bk-cur" className={SELECT} {...register("currency")}>
                <option value="TRY">TRY</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </AdminField>
          </div>
          <AdminField
            id="bk-instr"
            label={t("form.instructions")}
            error={msg(e.instructions?.message)}
          >
            <textarea
              id="bk-instr"
              rows={2}
              dir="auto"
              placeholder={t("form.instructionsPlaceholder")}
              className={TEXTAREA}
              {...register("instructions")}
            />
          </AdminField>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
            <Checkbox
              checked={isActive}
              onCheckedChange={(v) => setValue("isActive", v === true)}
            />
            {t("form.active")}
          </label>

          {e.root?.message && (
            <p role="alert" className="text-sm text-error-foreground">
              {e.root.message}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="neutral" size="default" onClick={onClose}>
              {t("form.cancel")}
            </Button>
            <Button
              type="submit"
              size="default"
              disabled={formState.isSubmitting}
              aria-busy={formState.isSubmitting || undefined}
            >
              {account ? t("form.save") : t("form.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
