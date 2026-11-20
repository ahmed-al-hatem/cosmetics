"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLinkIcon, FileTextIcon, LoaderCircleIcon, MessageCircleIcon } from "lucide-react";
import { Banner, type BannerTone } from "@/components/states/banner";
import { useToast } from "@/components/states/toast";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { orders } from "@/db/schema";
import { CARRIERS } from "@/features/orders/carriers";
import {
  cancelOrderSchema,
  shipOrderSchema,
  type CancelOrderFormInput,
  type ShipOrderFormInput,
} from "@/features/orders/schemas";
import {
  extendPaymentDueAction,
  reviewReceiptAction,
  transitionOrderAction,
} from "@/features/orders/server/admin-actions";
import { ORDER_TRANSITIONS } from "@/features/orders/status";
import { rejectReceiptSchema } from "@/features/payments/schemas";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

type Order = typeof orders.$inferSelect;
type Result = { ok: true } | { ok: false; code: string };

/** الحوار على الموبايل: شيت من تحت (canvas `M-Reject`)، وعلى سطح المكتب بالنص */
const SHEET_ON_MOBILE =
  "max-md:inset-x-0 max-md:start-0 max-md:top-auto max-md:bottom-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:pb-[calc(1rem+env(safe-area-inset-bottom))] max-md:rtl:translate-x-0";

const OTHER_CARRIER = "__other";

/** رقم الطلب جوّا جملة عربية (`#10482؟`) */
const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

type Dialog = "reject" | "cancel" | "confirmWhatsapp" | "confirmBank" | "returned" | null;

/**
 * الإجراء التالي بصفحة الطلب باللوحة. كل زر بيستدعي action واحد (requireAdmin + Zod + سجل باسم
 * الأدمن بالسيرفر)، وبعد النجاح toast + router.refresh() (الصفحة ƒ). على الموبايل الأزرار الرئيسية
 * بشريط ثابت تحت (canvas `M-Order`).
 */
export function AdminOrderActions({
  order,
  pendingReceipt,
  reservation,
  extendHours,
  remindUrl,
}: {
  order: {
    id: string;
    orderNumber: number;
    status: Order["status"];
    paymentMethod: Order["paymentMethod"];
    totalLabel: string;
  };
  pendingReceipt: { id: number; url: string | null; isPdf: boolean } | null;
  reservation: { tone: BannerTone; text: string } | null;
  /** «مدّد 24 ساعة» = الساعات من الآن لحد (المهلة الحالية + 24) — null = ما في تمديد */
  extendHours: number | null;
  remindUrl: string | null;
}) {
  const t = useTranslations("admin.order");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<Dialog>(null);
  const shipFormId = useId();
  const shipForm = useForm<ShipOrderFormInput>({
    resolver: zodResolver(shipOrderSchema),
    defaultValues: { orderId: order.id, to: "shipped", carrierName: "", trackingNumber: "" },
  });

  const next = ORDER_TRANSITIONS[order.status];
  const canCancel = next.includes("cancelled");

  /** بيرجّع true بالنجاح (الحوار بيتسكّر) */
  async function run(action: () => Promise<Result>, done: string): Promise<boolean> {
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(tErrors(result.code as never));
        return false;
      }
      toast.show(done);
      setDialog(null);
      router.refresh();
      return true;
    } catch {
      toast.error(tErrors("UNKNOWN"));
      return false;
    }
  }

  function runNow(action: () => Promise<Result>, done: string) {
    startTransition(async () => {
      await run(action, done);
    });
  }

  const transition = (to: "processing" | "delivered") =>
    runNow(() => transitionOrderAction({ orderId: order.id, to }), t(`actions.done.${to}`));

  /* ── الأزرار الرئيسية (شريط الموبايل / بطاقة سطح المكتب) ── */
  let primary: ReactNode = null;
  if (pendingReceipt) {
    primary = (
      <>
        <Button
          type="button"
          variant="neutral"
          size="default"
          className="flex-1"
          disabled={pending}
          onClick={() => setDialog("reject")}
        >
          {t("receipt.reject")}
        </Button>
        <Button
          type="button"
          size="default"
          className="flex-1"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={() =>
            runNow(
              () => reviewReceiptAction({ receiptId: pendingReceipt.id, decision: "approve" }),
              t("receipt.approved"),
            )
          }
        >
          {pending && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
          {pending ? t("receipt.approving") : t("receipt.approve")}
        </Button>
      </>
    );
  } else if (order.status === "awaiting_payment") {
    primary =
      order.paymentMethod === "whatsapp" ? (
        <Button
          type="button"
          size="default"
          className="flex-1"
          disabled={pending}
          onClick={() => setDialog("confirmWhatsapp")}
        >
          {t("actions.confirmWhatsapp")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="neutral"
          size="default"
          className="flex-1"
          disabled={pending}
          onClick={() => setDialog("confirmBank")}
        >
          {t("actions.confirmBank")}
        </Button>
      );
  } else if (order.status === "new") {
    primary = (
      <BusyButton
        pending={pending}
        label={t("actions.process")}
        onClick={() => transition("processing")}
      />
    );
  } else if (order.status === "processing") {
    primary = <ShipSubmit formId={shipFormId} form={shipForm} />;
  } else if (order.status === "shipped") {
    primary = (
      <>
        <Button
          type="button"
          variant="neutral"
          size="default"
          className="flex-1"
          disabled={pending}
          onClick={() => setDialog("returned")}
        >
          {t("actions.return")}
        </Button>
        <BusyButton
          pending={pending}
          label={t("actions.deliver")}
          onClick={() => transition("delivered")}
        />
      </>
    );
  } else if (order.status === "delivered") {
    primary = (
      <Button
        type="button"
        variant="neutral"
        size="default"
        className="flex-1"
        disabled={pending}
        onClick={() => setDialog("returned")}
      >
        {t("actions.return")}
      </Button>
    );
  }

  return (
    <>
      {reservation && (
        <div className="flex flex-col gap-2">
          <Banner tone={reservation.tone}>{reservation.text}</Banner>
          {(extendHours !== null || remindUrl) && (
            <div className="flex flex-wrap gap-2">
              {extendHours !== null && (
                <Button
                  type="button"
                  variant="neutral"
                  size="default"
                  className="flex-1 md:flex-none"
                  disabled={pending}
                  onClick={() =>
                    runNow(
                      () => extendPaymentDueAction({ orderId: order.id, hours: extendHours }),
                      t("reservation.extended"),
                    )
                  }
                >
                  {t("reservation.extend")}
                </Button>
              )}
              {remindUrl && (
                <Button asChild variant="neutral" size="default" className="flex-1 md:flex-none">
                  <a href={remindUrl} target="_blank" rel="noopener noreferrer">
                    <MessageCircleIcon strokeWidth={1.8} aria-hidden="true" />
                    {t("remind.label")}
                  </a>
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {pendingReceipt && (
        <section className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 md:p-5">
          <h2 className="text-[15px] font-bold">{t("receipt.title")}</h2>
          <ReceiptPreview receipt={pendingReceipt} orderNumber={order.orderNumber} />
          <p className="text-[13px] text-muted-foreground">
            {t.rich("receipt.check", {
              total: order.totalLabel,
              b: (chunks) => <strong className="whitespace-nowrap">{chunks}</strong>,
            })}
          </p>
        </section>
      )}

      {order.status === "processing" && (
        <ShipForm
          formId={shipFormId}
          form={shipForm}
          onShip={(values) => run(() => transitionOrderAction(values), t("actions.done.shipped"))}
        />
      )}

      {(primary || canCancel) && (
        <section className="flex flex-col gap-2.5 md:rounded-xl md:border md:border-border md:bg-card md:p-5">
          {primary && (
            <>
              <h2 className="sr-only md:not-sr-only md:text-[15px] md:font-bold">
                {t("actions.title")}
              </h2>
              {/* موبايل: شريط ثابت تحت؛ سطح المكتب: داخل البطاقة */}
              <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-border bg-background px-3 pt-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(24,27,31,.06)] md:static md:z-auto md:border-0 md:p-0 md:shadow-none">
                {primary}
              </div>
            </>
          )}
          {canCancel && (
            <Button
              type="button"
              variant="link"
              className="min-h-11 self-center font-bold text-destructive hover:text-error-foreground md:self-start"
              disabled={pending}
              onClick={() => setDialog("cancel")}
            >
              {t("actions.cancel")}
            </Button>
          )}
        </section>
      )}

      {pendingReceipt && (
        <ReasonDialog
          open={dialog === "reject"}
          onOpenChange={(o) => setDialog(o ? "reject" : null)}
          title={t("reject.title")}
          body={t("reject.body")}
          label={t("reject.reasonLabel")}
          hint={t("reject.reasonHint")}
          confirm={t("reject.confirm")}
          schema={rejectReceiptSchema.pick({ reason: true })}
          onConfirm={(reason) =>
            run(
              () =>
                reviewReceiptAction({ receiptId: pendingReceipt.id, decision: "reject", reason }),
              t("reject.done"),
            )
          }
        />
      )}

      {canCancel && (
        <ReasonDialog
          open={dialog === "cancel"}
          onOpenChange={(o) => setDialog(o ? "cancel" : null)}
          title={t.rich("cancel.title", { number: `#${order.orderNumber}`, ltr })}
          body={t("cancel.body")}
          label={t("cancel.reasonLabel")}
          hint={t("cancel.reasonHint")}
          confirm={t("cancel.confirm")}
          schema={cancelOrderSchema.pick({ reason: true })}
          onConfirm={(reason) =>
            run(
              () =>
                transitionOrderAction({
                  orderId: order.id,
                  to: "cancelled",
                  reason,
                } satisfies CancelOrderFormInput),
              t("actions.done.cancelled"),
            )
          }
        />
      )}

      <ConfirmWhatsappDialog
        open={dialog === "confirmWhatsapp"}
        onOpenChange={(o) => setDialog(o ? "confirmWhatsapp" : null)}
        onConfirm={(paymentStatus) =>
          run(
            () => transitionOrderAction({ orderId: order.id, to: "new", paymentStatus }),
            t("actions.done.new"),
          )
        }
      />

      <SimpleConfirmDialog
        open={dialog === "confirmBank"}
        onOpenChange={(o) => setDialog(o ? "confirmBank" : null)}
        title={t("confirmBank.title")}
        body={t("confirmBank.body")}
        confirm={t("confirmBank.confirm")}
        onConfirm={() =>
          run(() => transitionOrderAction({ orderId: order.id, to: "new" }), t("actions.done.new"))
        }
      />

      <ReturnDialog
        open={dialog === "returned"}
        onOpenChange={(o) => setDialog(o ? "returned" : null)}
        title={t.rich("returned.title", { number: `#${order.orderNumber}`, ltr })}
        onConfirm={(restock) =>
          run(
            () => transitionOrderAction({ orderId: order.id, to: "returned", restock }),
            t("actions.done.returned"),
          )
        }
      />
    </>
  );
}

/* ───────────────────────── Pieces ───────────────────────── */

function BusyButton({
  pending,
  label,
  onClick,
}: {
  pending: boolean;
  label: string;
  onClick: () => void;
}) {
  const t = useTranslations("admin.order.dialog");
  return (
    <Button
      type="button"
      size="default"
      className="flex-1"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={onClick}
    >
      {pending && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
      {pending ? t("working") : label}
    </Button>
  );
}

function ReceiptPreview({
  receipt,
  orderNumber,
}: {
  receipt: { url: string | null; isPdf: boolean };
  orderNumber: number;
}) {
  const t = useTranslations("admin.order.receipt");
  if (!receipt.url) {
    return <Banner tone="error">{t("unavailable")}</Banner>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {receipt.isPdf ? (
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-faint bg-muted p-4 text-foreground-soft">
          <FileTextIcon className="size-6 shrink-0" strokeWidth={1.6} aria-hidden="true" />
          <span>{t("pdf")}</span>
        </div>
      ) : (
        <a href={receipt.url} target="_blank" rel="noopener noreferrer" className="block">
          {/* رابط R2 موقّع ومؤقت (5 دقائق) — next/image بيكاشه، فـ <img> عادي مقصود */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receipt.url}
            alt={t("alt", { number: `#${orderNumber}` })}
            className="max-h-80 w-full rounded-lg border border-border bg-muted object-contain"
          />
        </a>
      )}
      <a
        href={receipt.url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 self-start font-bold text-link underline underline-offset-4 hover:text-link-hover"
      >
        <ExternalLinkIcon className="size-4" aria-hidden="true" />
        {t("open")}
      </a>
      <span className="text-xs text-muted-foreground">{t("expires")}</span>
    </div>
  );
}

type ShipFormApi = ReturnType<typeof useForm<ShipOrderFormInput>>;

/** نموذج الشحن — نفس `shipOrderSchema` تبع الـ action. الزر بالشريط (`ShipSubmit`) مربوط بـ `form=` */
function ShipForm({
  formId,
  form,
  onShip,
}: {
  formId: string;
  form: ShipFormApi;
  onShip: (values: ShipOrderFormInput) => Promise<boolean>;
}) {
  const t = useTranslations("admin.order.ship");
  const [choice, setChoice] = useState("");
  const { errors } = form.formState;
  const [carrier, tracking] = useWatch({
    control: form.control,
    name: ["carrierName", "trackingNumber"],
  });

  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 md:p-5">
      <h2 className="text-[15px] font-bold">{t("title")}</h2>
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit(async (values) => {
          await onShip(values);
        })}
      >
        <div className="flex flex-col gap-1.5">
          <span id={`${formId}-carrier`} className="text-[13px] font-bold">
            {t("carrier")}
          </span>
          <Select
            value={choice}
            onValueChange={(value) => {
              setChoice(value);
              form.setValue("carrierName", value === OTHER_CARRIER ? "" : value, {
                shouldValidate: true,
                shouldDirty: true,
              });
            }}
          >
            <SelectTrigger
              aria-labelledby={`${formId}-carrier`}
              className="data-[size=default]:h-11"
            >
              <SelectValue placeholder={t("carrierPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {CARRIERS.map((c) => (
                <SelectItem key={c.id} value={c.name}>
                  <bdi>{c.name}</bdi>
                </SelectItem>
              ))}
              <SelectItem value={OTHER_CARRIER}>{t("other")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {choice === OTHER_CARRIER && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${formId}-other`} className="text-[13px] font-bold">
              {t("otherName")}
            </label>
            <Input
              id={`${formId}-other`}
              dir="auto"
              className="h-11"
              aria-invalid={!!errors.carrierName || undefined}
              {...form.register("carrierName")}
            />
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${formId}-tracking`} className="text-[13px] font-bold">
            {t("tracking")}
          </label>
          <Input
            id={`${formId}-tracking`}
            dir="ltr"
            autoComplete="off"
            className="h-11"
            aria-invalid={!!errors.trackingNumber || undefined}
            {...form.register("trackingNumber")}
          />
        </div>
        {!(carrier.trim() && tracking.trim()) && (
          <p className="text-[13px] text-muted-foreground">{t("hint")}</p>
        )}
      </form>
    </section>
  );
}

/** «تأكيد الشحن» — معطّل لحد ما الشركة ورقم التتبع ينكتبوا */
function ShipSubmit({ formId, form }: { formId: string; form: ShipFormApi }) {
  const t = useTranslations("admin.order.ship");
  const [carrier, tracking] = useWatch({
    control: form.control,
    name: ["carrierName", "trackingNumber"],
  });
  const busy = form.formState.isSubmitting;
  const ready = carrier.trim() !== "" && tracking.trim() !== "";

  return (
    <Button
      type="submit"
      form={formId}
      size="default"
      className="flex-1"
      disabled={!ready || busy}
      aria-busy={busy || undefined}
    >
      {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
      {busy ? t("submitting") : t("submit")}
    </Button>
  );
}

/* ───────────────────────── Dialogs ───────────────────────── */

function ReasonDialog({
  open,
  onOpenChange,
  title,
  body,
  label,
  hint,
  confirm,
  schema,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  body: string;
  label: string;
  hint: string;
  confirm: string;
  /** حقل `reason` من schema الـ action نفسه (`.pick`) */
  schema: z.ZodObject<{ reason: z.ZodString }>;
  onConfirm: (reason: string) => Promise<boolean>;
}) {
  const t = useTranslations("admin.order.dialog");
  const id = useId();
  const form = useForm<{ reason: string }>({
    resolver: zodResolver(schema),
    defaultValues: { reason: "" },
    mode: "onChange",
  });
  const reason = useWatch({ control: form.control, name: "reason" });
  const busy = form.formState.isSubmitting;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        if (!o) form.reset();
        onOpenChange(o);
      }}
    >
      <AlertDialogContent className={SHEET_ON_MOBILE}>
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={form.handleSubmit(async ({ reason }) => {
            if (await onConfirm(reason)) form.reset();
          })}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{body}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-[13px] font-bold">
              {label}
            </label>
            <textarea
              id={id}
              rows={3}
              dir="auto"
              maxLength={500}
              aria-describedby={`${id}-hint`}
              className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-base leading-relaxed focus-visible:border-ring"
              {...form.register("reason")}
            />
            <span id={`${id}-hint`} className="text-[13px] text-muted-foreground">
              {hint}
            </span>
          </div>
          <AlertDialogFooter className="flex-row gap-2">
            <Button
              type="button"
              variant="neutral"
              size="default"
              className="flex-1"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              {t("back")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              size="default"
              className="flex-1"
              disabled={!reason.trim() || busy}
              aria-busy={busy || undefined}
            >
              {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              {busy ? t("working") : confirm}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function SimpleConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirm,
  children,
  confirmDisabled,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  body: string;
  confirm: string;
  children?: ReactNode;
  confirmDisabled?: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  const t = useTranslations("admin.order.dialog");
  const [busy, setBusy] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <AlertDialogContent className={SHEET_ON_MOBILE}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="flex-row gap-2">
          <Button
            type="button"
            variant="neutral"
            size="default"
            className="flex-1"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("back")}
          </Button>
          <Button
            type="button"
            size="default"
            className="flex-1"
            disabled={busy || confirmDisabled}
            aria-busy={busy || undefined}
            onClick={async () => {
              setBusy(true);
              await onConfirm();
              setBusy(false);
            }}
          >
            {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
            {busy ? t("working") : confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** تأكيد طلب واتساب: الأدمن لازم يختار «دفع» أو «عند الاستلام» (السيرفر بيرفض بدونه) */
function ConfirmWhatsappDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (paymentStatus: "verified" | "collect_on_delivery") => Promise<boolean>;
}) {
  const t = useTranslations("admin.order.confirmWhatsapp");
  const [choice, setChoice] = useState<"verified" | "collect_on_delivery" | null>(null);

  return (
    <SimpleConfirmDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setChoice(null);
        onOpenChange(o);
      }}
      title={t("title")}
      body={t("body")}
      confirm={t("confirm")}
      confirmDisabled={!choice}
      onConfirm={() => onConfirm(choice!)}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("title")}</legend>
        {(
          [
            ["verified", t("verified"), t("verifiedHint")],
            ["collect_on_delivery", t("cod"), t("codHint")],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-background p-3 has-[:checked]:border-primary has-[:checked]:bg-accent"
          >
            <input
              type="radio"
              name="whatsapp-payment"
              value={value}
              checked={choice === value}
              onChange={() => setChoice(value)}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-bold">{label}</span>
              <span className="text-[13px] text-foreground-soft">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </SimpleConfirmDialog>
  );
}

function ReturnDialog({
  open,
  onOpenChange,
  title,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  onConfirm: (restock: boolean) => Promise<boolean>;
}) {
  const t = useTranslations("admin.order.returned");
  const id = useId();
  const [restock, setRestock] = useState(true);

  return (
    <SimpleConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      body={t("body")}
      confirm={t("confirm")}
      onConfirm={() => onConfirm(restock)}
    >
      <label htmlFor={id} className={cn("flex min-h-11 cursor-pointer items-center gap-2.5")}>
        <Checkbox id={id} checked={restock} onCheckedChange={(v) => setRestock(v === true)} />
        {t("restock")}
      </label>
    </SimpleConfirmDialog>
  );
}
