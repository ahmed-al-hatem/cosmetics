"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ADJUST_NOTE_MAX,
  MANUAL_MOVEMENT_TYPES,
  movementSign,
  type ManualMovementType,
} from "@/features/inventory/admin";
import {
  stockAdjustSchema,
  type StockAdjustFormInput,
  type StockAdjustInput,
} from "@/features/inventory/schemas";
import { adjustStockAction, setBatchDepletedAction } from "@/features/inventory/server/actions";
import { useRouter } from "@/i18n/navigation";

/** اسم منتج (ممكن لاتيني) جوا جملة عربية: « » والـ ؟ ما بيتلخبطوا */
const isolate = (s: string) => `⁨${s}⁩`;

type AdjustVariant = { id: number; name: string; onHand: number; reserved: number };

const HINT = { in: "hintIn", out: "hintOut", both: "hintBoth" } as const;

/** زر «تعديل المخزون» + النافذة (canvas `A-Inventory`: الكمية موقّعة + السبب) */
export function AdjustStockButton({ variant }: { variant: AdjustVariant }) {
  const t = useTranslations("admin.inventory.restock");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="neutral" size="sm" onClick={() => setOpen(true)}>
        {t("adjust")}
      </Button>
      {open && <AdjustStockDialog variant={variant} onClose={() => setOpen(false)} />}
    </>
  );
}

function AdjustStockDialog({ variant, onClose }: { variant: AdjustVariant; onClose: () => void }) {
  const t = useTranslations("admin.inventory");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const { register, handleSubmit, getValues, setValue, setError, formState, control } = useForm<
    StockAdjustFormInput,
    unknown,
    StockAdjustInput
  >({
    resolver: zodResolver(stockAdjustSchema),
    defaultValues: { variantId: variant.id, type: "restock", quantity: "", note: "" },
  });
  const [type, quantity] = useWatch({ control, name: ["type", "quantity"] });
  const sign = movementSign(type as ManualMovementType);

  // معاينة: الكمية بعد التعديل (إذا الرقم صالح)
  const n = Number((quantity ?? "").trim().replace(/−/g, "-"));
  const preview = Number.isInteger(n) && n !== 0 ? variant.onHand + n : null;
  const belowReserved = preview !== null && preview < variant.reserved;

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  // الـ action بيتحقق من القيم الخام (z.input) — مش ناتج الـ schema (رقم بدل النص)
  async function onSubmit() {
    try {
      const result = await adjustStockAction(getValues());
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [path, message] of Object.entries(result.fieldErrors)) {
            setError(path as FieldPath<StockAdjustFormInput>, { message });
          }
          return;
        }
        setError(result.code === "STOCK_BELOW_RESERVED" ? "quantity" : "root", {
          message: tErrors(result.code as never),
        });
        return;
      }
      toast.show(t("adjust.done"));
      onClose();
      router.refresh();
    } catch {
      setError("root", { message: tErrors("UNKNOWN") });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("adjust.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pe-10">
            {t("adjust.title", { name: isolate(variant.name) })}
          </DialogTitle>
          <DialogDescription>
            {t("adjust.body")}{" "}
            {t("adjust.current", {
              onHand: variant.onHand,
              reserved: variant.reserved,
              available: variant.onHand - variant.reserved,
            })}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <AdminField id="adj-type" label={t("adjust.type")}>
            <Select
              value={type}
              onValueChange={(v) =>
                setValue("type", v as ManualMovementType, { shouldValidate: formState.isSubmitted })
              }
            >
              <SelectTrigger id="adj-type" className="w-full data-[size=default]:h-12">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MANUAL_MOVEMENT_TYPES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`types.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </AdminField>

          <AdminField
            id="adj-qty"
            label={t("adjust.quantity")}
            hint={
              preview !== null
                ? belowReserved
                  ? t("adjust.belowReserved", { reserved: variant.reserved })
                  : t("adjust.after", {
                      onHand: preview,
                      available: preview - variant.reserved,
                    })
                : t(`adjust.${HINT[sign]}`)
            }
            hintTone={belowReserved ? "warning" : undefined}
            error={msg(formState.errors.quantity?.message)}
          >
            <Input
              id="adj-qty"
              dir="ltr"
              inputMode="text"
              autoComplete="off"
              placeholder={sign === "out" ? "-3" : "12"}
              aria-invalid={!!formState.errors.quantity || undefined}
              className="h-12"
              {...register("quantity")}
            />
          </AdminField>

          <AdminField
            id="adj-note"
            label={t("adjust.note")}
            hint={t("adjust.noteHint")}
            error={msg(formState.errors.note?.message)}
          >
            <textarea
              id="adj-note"
              rows={2}
              maxLength={ADJUST_NOTE_MAX}
              aria-invalid={!!formState.errors.note || undefined}
              className={TEXTAREA}
              {...register("note")}
            />
          </AdminField>

          {formState.errors.root?.message && (
            <p role="alert" className="text-sm text-error-foreground">
              {formState.errors.root.message}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="neutral" size="default" onClick={onClose}>
              {t("adjust.cancel")}
            </Button>
            <Button
              type="submit"
              size="default"
              disabled={formState.isSubmitting}
              aria-busy={formState.isSubmitting || undefined}
            >
              {t("adjust.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** «خلصت»: تأكيد، وبعدها الدفعة بتختفي من القائمة (الكمية بالمخزون ما بتتغيّر) */
export function BatchDepletedButton({ batchId, name }: { batchId: number; name: string }) {
  const t = useTranslations("admin.inventory.batches");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      try {
        const result = await setBatchDepletedAction({ batchId, depleted: true });
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(t("done"));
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
        aria-label={t("depletedAria", { name })}
        className="h-11 shrink-0 px-1 font-bold"
        onClick={() => setOpen(true)}
      >
        {t("depleted")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("dialog.title", { name: isolate(name) })}</AlertDialogTitle>
          <AlertDialogDescription>{t("dialog.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("dialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={confirm}
          >
            {t("dialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
