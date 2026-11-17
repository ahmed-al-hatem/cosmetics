"use client";

import { useId, useState, type ReactNode } from "react";
import { useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveLastOrderToken } from "@/features/orders/last-order";
import {
  trackOrderSchema,
  type TrackOrderFormInput,
  type TrackOrderInput,
} from "@/features/orders/schemas";
import { trackOrderAction } from "@/features/orders/server/track-actions";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { waLink } from "@/utils/whatsapp";

type Path = FieldPath<TrackOrderFormInput>;

/**
 * فورم التتبّع (S-Track): رقم الطلب + الهاتف ← `/order/<token>`. رقم أو هاتف غلط ← رسالة وحدة
 * (`errors.TRACK_NOT_FOUND`) مع رابط واتساب المتجر إذا موجود. النجاح بيحفظ التوكن كـ«آخر طلب».
 */
export function TrackForm({ storeWhatsapp }: { storeWhatsapp: string }) {
  const t = useTranslations("track");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  const router = useRouter();
  const uid = useId();
  const id = (path: Path) => `${uid}-${path}`;
  const [done, setDone] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const form = useForm<TrackOrderFormInput, unknown, TrackOrderInput>({
    resolver: zodResolver(trackOrderSchema),
    defaultValues: { orderNumber: "", phone: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const message = (m: string | undefined) =>
    m?.startsWith("invalid_") ? tValidation(m as "invalid_phone") : m;
  const fieldError = (path: Path) => message(errors[path]?.message);

  // بأي تعديل بالحقول بتختفي الرسالة العامة (متل التصميم)
  const clearRoot = () => {
    if (errors.root) form.clearErrors("root");
    setNotFound(false);
  };

  const onSubmit = form.handleSubmit(async () => {
    setNotFound(false);
    let result: Awaited<ReturnType<typeof trackOrderAction>>;
    try {
      // نبعت القيم كما كتبها الزبون — الـ action بيتحقق ويحوّل من جديد
      result = await trackOrderAction(form.getValues());
    } catch {
      form.setError("root", { message: t("network") });
      return;
    }

    if (result.ok) {
      setDone(true);
      saveLastOrderToken(result.data.trackingToken);
      router.push({ pathname: "/order/[token]", params: { token: result.data.trackingToken } });
      return;
    }

    for (const [path, m] of Object.entries(result.fieldErrors ?? {})) {
      form.setError(path as Path, { message: m });
    }
    if (result.code === "TRACK_NOT_FOUND") setNotFound(true);
    if (!result.fieldErrors) form.setError("root", { message: tErrors(result.code) });
  });

  const busy = isSubmitting || done;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl leading-snug font-bold">{t("title")}</h1>
        <p className="leading-relaxed text-muted-foreground">{t("intro")}</p>
      </div>

      <Field
        id={id("orderNumber")}
        label={t("orderNumber")}
        hint={t("orderNumberHint")}
        error={fieldError("orderNumber")}
      >
        {(aria) => (
          <Input
            {...aria}
            dir="ltr"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t("orderNumberPlaceholder")}
            className="h-12 text-base"
            {...form.register("orderNumber", { onChange: clearRoot })}
          />
        )}
      </Field>

      <Field id={id("phone")} label={t("phone")} error={fieldError("phone")}>
        {(aria) => (
          <div
            dir="ltr"
            className={cn(
              "flex h-12 overflow-hidden rounded-lg border border-input bg-background focus-within:border-ring focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
              aria["aria-invalid"] && "border-destructive",
            )}
          >
            <span className="flex items-center border-e border-input bg-disabled-field px-3 text-base text-foreground-soft">
              {t("phonePrefix")}
            </span>
            <input
              {...aria}
              dir="ltr"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder={t("phonePlaceholder")}
              className="min-w-0 flex-1 bg-transparent px-3 text-base text-foreground outline-none placeholder:text-faint"
              {...form.register("phone", { onChange: clearRoot })}
            />
          </div>
        )}
      </Field>

      {errors.root?.message && (
        <Banner
          tone="error"
          action={
            notFound && storeWhatsapp ? (
              <a
                href={waLink(storeWhatsapp, t("whatsappMessage"))}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center px-2 font-bold underline"
              >
                {t("whatsapp")}
              </a>
            ) : undefined
          }
        >
          {errors.root.message}
        </Banner>
      )}

      <Button type="submit" size="lg" disabled={busy}>
        {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        {busy ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}

type AriaProps = {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
};

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: (aria: AriaProps) => ReactNode;
}) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-caption text-destructive">
          {error}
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
