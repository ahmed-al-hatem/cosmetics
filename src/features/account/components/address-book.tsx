"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { MapPinIcon, PencilIcon, PlusIcon, StarIcon, Trash2Icon } from "lucide-react";
import { useToast } from "@/components/states/toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { addressLines } from "@/features/account/address";
import { MAX_ADDRESSES } from "@/features/account/errors";
import type { SavedAddress } from "@/features/account/server/account";
import { deleteAddressAction, setDefaultAddressAction } from "@/features/account/server/actions";
import type { CheckoutProvince } from "@/features/checkout/server/checkout-page";
import { useRouter } from "@/i18n/navigation";
import { formatPhone } from "@/utils/format";
import { AddressForm } from "./address-form";

/**
 * «عناويني» بـ /account: كروت العناوين (الافتراضي أول)، إضافة وتعديل بـ Sheet من تحت، حذف بتأكيد،
 * و«اجعله الافتراضي». بعد أي تغيير ← router.refresh() (الصفحة ƒ، البيانات من السيرفر).
 */
export function AddressBook({
  addresses,
  provinces,
}: {
  addresses: SavedAddress[];
  provinces: CheckoutProvince[];
}) {
  const t = useTranslations("account.addresses");
  const tForm = useTranslations("account.addressForm");
  const tErrors = useTranslations("errors");
  const tSite = useTranslations("states.toast");
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  /** null = مسكّر، "new" = إضافة، وإلا العنوان اللي عم يتعدّل */
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);
  const [deleting, setDeleting] = useState<SavedAddress | null>(null);

  const full = addresses.length >= MAX_ADDRESSES;
  const editingAddress = editing === "new" ? null : editing;

  function run(action: () => Promise<{ ok: boolean; code?: string }>, done: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(done);
        router.refresh();
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  }

  return (
    <section aria-labelledby="addresses-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="addresses-title" className="text-lg leading-snug font-bold">
          {t("title")}
        </h2>
        {addresses.length > 0 && (
          <Button
            type="button"
            variant="neutral"
            size="default"
            disabled={full}
            onClick={() => setEditing("new")}
          >
            <PlusIcon aria-hidden="true" />
            {t("add")}
          </Button>
        )}
      </div>
      {full && (
        <p className="text-caption text-muted-foreground">{t("limit", { max: MAX_ADDRESSES })}</p>
      )}

      {addresses.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-input p-4">
          <p className="flex items-start gap-2 leading-relaxed text-foreground-soft">
            <MapPinIcon className="mt-1 size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            {t("empty")}
          </p>
          <Button type="button" onClick={() => setEditing("new")}>
            <PlusIcon aria-hidden="true" />
            {t("add")}
          </Button>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" aria-busy={pending || undefined}>
          {addresses.map((a) => {
            const [line1, line2] = addressLines(a);
            return (
              <li
                key={a.id}
                className="flex flex-col gap-2 rounded-lg border border-input bg-card p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="leading-snug font-bold" dir="auto">
                    {a.label || a.fullName}
                  </p>
                  {a.isDefault && <Badge>{t("default")}</Badge>}
                </div>
                <div className="flex flex-col text-sm leading-relaxed text-foreground-soft">
                  {a.label && <span dir="auto">{a.fullName}</span>}
                  <span dir="ltr" className="self-start">
                    {formatPhone(a.phone)}
                  </span>
                  <span dir="auto">{line1}</span>
                  <span dir="auto">{line2}</span>
                </div>
                <div className="-ms-2 flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    disabled={pending}
                    onClick={() => setEditing(a)}
                  >
                    <PencilIcon aria-hidden="true" />
                    {t("edit")}
                  </Button>
                  {!a.isDefault && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="default"
                      disabled={pending}
                      onClick={() => run(() => setDefaultAddressAction(a.id), t("defaultChanged"))}
                    >
                      <StarIcon aria-hidden="true" />
                      {t("makeDefault")}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    disabled={pending}
                    className="text-destructive"
                    onClick={() => setDeleting(a)}
                  >
                    <Trash2Icon aria-hidden="true" />
                    {t("delete")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent
          side="bottom"
          closeLabel={tSite("close")}
          className="mx-auto w-full max-w-xl overflow-y-auto px-4 pt-4 pb-6"
        >
          <SheetHeader className="p-0">
            <SheetTitle>{editingAddress ? tForm("editTitle") : tForm("addTitle")}</SheetTitle>
          </SheetHeader>
          {editing !== null && (
            <AddressForm
              key={editingAddress?.id ?? "new"}
              address={editingAddress}
              provinces={provinces}
              canBeDefault={addresses.length > 0 && !editingAddress?.isDefault}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                toast.show(t("saved"));
                router.refresh();
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteConfirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting &&
                t("deleteConfirm.body", { label: deleting.label || addressLines(deleting)[0] })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("deleteConfirm.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-error-foreground"
              onClick={() => {
                const target = deleting;
                setDeleting(null);
                if (target) run(() => deleteAddressAction(target.id), t("deleted"));
              }}
            >
              {t("deleteConfirm.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
