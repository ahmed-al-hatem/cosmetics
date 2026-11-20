"use client";

import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormRegister,
  type UseFormSetValue,
  type FieldErrors,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AdminField, TEXTAREA } from "@/components/admin/admin-field";
import { useToast } from "@/components/states/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  exchangeRateSchema,
  settingsFormSchema,
  type SettingsFormInput,
  type SettingsInput,
} from "@/features/settings/schemas";
import type { SettingsPageData } from "@/features/settings/server/admin-settings";
import { saveSettingsAction, sendTelegramTestAction } from "@/features/settings/server/actions";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatRelative, formatTry, formatUsdCents } from "@/utils/format";
import { parseUsdCents, usdCentsToInput, usdCentsToTry } from "@/utils/money";
import { AdminAccounts } from "./admin-accounts";
import { AdminBankAccounts } from "./admin-bank-accounts";
import { Section } from "./settings-section";

const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-disabled-field aria-invalid:border-destructive";

/** السعر بمعاينة سعر الصرف (canvas: «منتج سعره $8.40») */
const SAMPLE_USD_CENTS = 840;

type Form = SettingsFormInput;
type Msg = (m: string | undefined) => string | undefined;

/** القيم المحفوظة ← قيم الفورم (نصوص متل ما بتنكتب) */
function toFormValues({ settings: s, rate }: SettingsPageData): Form {
  const p = s.store_profile;
  const b = s.home_banner;
  const loc = (v: { ar: string; tr?: string; en?: string } | undefined) => ({
    ...v,
    ar: v?.ar ?? "",
  });
  return {
    profile: {
      name: loc(p.name),
      phone: p.phone ?? "",
      whatsapp: p.whatsapp ?? "",
      email: p.email ?? "",
      address: loc(p.address),
      mapUrl: p.mapUrl ?? "",
      workingHours: loc(p.workingHours),
      social: {
        instagram: p.social?.instagram ?? "",
        facebook: p.social?.facebook ?? "",
        tiktok: p.social?.tiktok ?? "",
      },
      footerText: loc(p.footerText),
      logoKey: p.logoKey ?? "",
    },
    rate: rate ? String(Number(rate.value)) : "",
    shipping: {
      mode: s.shipping.mode,
      flatRate:
        s.shipping.flatRateUsdCents != null ? usdCentsToInput(s.shipping.flatRateUsdCents) : "",
      freeThreshold:
        s.shipping.freeShippingThresholdUsdCents != null
          ? usdCentsToInput(s.shipping.freeShippingThresholdUsdCents)
          : "",
    },
    payments: {
      bank_transfer: s.payment_methods.bank_transfer,
      whatsapp: s.payment_methods.whatsapp,
      cod: s.payment_methods.cod,
      bankHours: s.reservation_windows.bank_transfer?.toString() ?? "",
      whatsappHours: s.reservation_windows.whatsapp?.toString() ?? "",
    },
    telegram: {
      chatId: s.telegram.chatId ?? "",
      newOrder: s.telegram.events?.newOrder ?? true,
      receipt: s.telegram.events?.receipt ?? true,
    },
    banner: {
      enabled: b.enabled,
      badge: loc(b.badge),
      headline: loc(b.headline),
      title: loc(b.title),
      note: loc(b.note),
      cta: loc(b.cta),
      target:
        b.target.kind === "category"
          ? { kind: "category", categoryId: String(b.target.categoryId) }
          : b.target.kind === "product"
            ? { kind: "product", productId: String(b.target.productId) }
            : { kind: "all" },
    },
  };
}

/** أخطاء متداخلة بمسار منقّط ("profile.name.ar") */
function errorAt(errors: FieldErrors<Form>, path: string): string | undefined {
  let node: unknown = errors;
  for (const key of path.split(".")) node = (node as Record<string, unknown> | undefined)?.[key];
  return (node as { message?: string } | undefined)?.message;
}

/** صفحة الإعدادات (canvas `A-Settings`): فورم واحد بشريط «حفظ التغييرات»، والبنوك والأدمن لحالهم */
export function AdminSettingsPage({
  data,
  meId,
  now,
}: {
  data: SettingsPageData;
  meId: string;
  now: Date;
}) {
  const t = useTranslations("admin.settings");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const form = useForm<Form, unknown, SettingsInput>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: toFormValues(data),
  });
  const { register, control, formState, reset, setError, getValues, setValue, handleSubmit } = form;
  const dirty = formState.isDirty;

  // تنبيه المتصفح قبل ما تسكّر الصفحة بتغييرات مش محفوظة
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const msg: Msg = (m) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;
  const err = (path: string) => msg(errorAt(formState.errors, path));

  async function onSave() {
    try {
      // الـ action بيتحقق من القيم الخام (z.input)
      const values = getValues();
      const result = await saveSettingsAction(values);
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          setError(path as FieldPath<Form>, { message });
        }
        if (!result.fieldErrors) toast.error(tErrors(result.code as never));
        else toast.error(t("bar.invalid"));
        return;
      }
      reset(values);
      toast.show(result.data.rateChanged ? t("bar.savedRate") : t("bar.saved"));
      router.refresh();
    } catch {
      toast.error(tErrors("UNKNOWN"));
    }
  }

  const rateText = useWatch({ control, name: "rate" });
  const parsedRate = exchangeRateSchema.safeParse(rateText ?? "");
  const rate = parsedRate.success ? parsedRate.data : null;
  const tryOf = (usdText: string | undefined) => {
    const cents = parseUsdCents(usdText ?? "");
    return cents != null && rate ? formatTry(usdCentsToTry(cents, rate)) : null;
  };

  return (
    <div className="flex flex-col gap-4 px-3 py-3 pb-28 md:px-6 md:py-4">
      <p className="text-sm text-muted-foreground max-md:hidden">{t("intro")}</p>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Section title={t("store.title")} hint={t("store.hint")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField id="s-name" label={t("store.name")} error={err("profile.name.ar")}>
              <Input
                id="s-name"
                dir="auto"
                className="h-12"
                aria-invalid={!!err("profile.name.ar") || undefined}
                {...register("profile.name.ar")}
              />
            </AdminField>
            <AdminField
              id="s-wa"
              label={t("store.whatsapp")}
              hint={t("store.whatsappHint")}
              error={err("profile.whatsapp")}
            >
              <Input
                id="s-wa"
                dir="ltr"
                inputMode="tel"
                autoComplete="off"
                placeholder="+90 5XX XXX XX XX"
                className="h-12"
                aria-invalid={!!err("profile.whatsapp") || undefined}
                {...register("profile.whatsapp")}
              />
            </AdminField>
            <AdminField id="s-phone" label={t("store.phone")} error={err("profile.phone")}>
              <Input
                id="s-phone"
                dir="ltr"
                inputMode="tel"
                autoComplete="off"
                placeholder="+90 2XX XXX XX XX"
                className="h-12"
                aria-invalid={!!err("profile.phone") || undefined}
                {...register("profile.phone")}
              />
            </AdminField>
            <AdminField id="s-email" label={t("store.email")} error={err("profile.email")}>
              <Input
                id="s-email"
                dir="ltr"
                type="email"
                autoComplete="off"
                className="h-12"
                aria-invalid={!!err("profile.email") || undefined}
                {...register("profile.email")}
              />
            </AdminField>
          </div>
          <AdminField id="s-addr" label={t("store.address")} error={err("profile.address.ar")}>
            <Input
              id="s-addr"
              dir="auto"
              placeholder={t("store.addressPlaceholder")}
              className="h-12"
              {...register("profile.address.ar")}
            />
          </AdminField>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField
              id="s-hours"
              label={t("store.hours")}
              error={err("profile.workingHours.ar")}
            >
              <Input
                id="s-hours"
                placeholder={t("store.hoursPlaceholder")}
                className="h-12"
                {...register("profile.workingHours.ar")}
              />
            </AdminField>
            <AdminField
              id="s-map"
              label={t("store.mapUrl")}
              hint={t("store.optional")}
              error={err("profile.mapUrl")}
            >
              <Input
                id="s-map"
                dir="ltr"
                inputMode="url"
                placeholder="https://maps.app.goo.gl/…"
                className="h-12"
                aria-invalid={!!err("profile.mapUrl") || undefined}
                {...register("profile.mapUrl")}
              />
            </AdminField>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-bold">{t("store.social")}</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {(["instagram", "facebook", "tiktok"] as const).map((k) => (
                <AdminField
                  key={k}
                  id={`s-${k}`}
                  label={<span className="font-normal">{t(`store.${k}`)}</span>}
                  error={err(`profile.social.${k}`)}
                >
                  <Input
                    id={`s-${k}`}
                    dir="ltr"
                    inputMode="url"
                    placeholder="https://"
                    className="h-12"
                    aria-invalid={!!err(`profile.social.${k}`) || undefined}
                    {...register(`profile.social.${k}`)}
                  />
                </AdminField>
              ))}
            </div>
          </fieldset>
          <AdminField id="s-footer" label={t("store.footer")} error={err("profile.footerText.ar")}>
            <textarea
              id="s-footer"
              rows={2}
              className={TEXTAREA}
              {...register("profile.footerText.ar")}
            />
          </AdminField>
        </Section>

        <div className="flex flex-col gap-4">
          <Section title={t("rate.title")} hint={t("rate.hint")}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-40 flex-1">
                <AdminField id="s-rate" label={t("rate.label")} error={err("rate")}>
                  <Input
                    id="s-rate"
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-12"
                    aria-invalid={!!err("rate") || undefined}
                    {...register("rate")}
                  />
                </AdminField>
              </div>
              <p
                aria-live="polite"
                className="min-h-12 flex-[2_1_14rem] rounded-xl bg-accent px-3 py-2.5 leading-relaxed"
              >
                {t.rich("rate.preview", {
                  usd: formatUsdCents(SAMPLE_USD_CENTS),
                  try: rate ? formatTry(usdCentsToTry(SAMPLE_USD_CENTS, rate)) : "—",
                  b: (chunks) => <strong dir="ltr">{chunks}</strong>,
                })}
              </p>
            </div>
            <p className="text-[13px] text-muted-foreground">
              {data.rate
                ? data.rate.byName
                  ? t("rate.last", {
                      who: data.rate.byName,
                      when: formatRelative(data.rate.createdAt, now),
                    })
                  : t("rate.lastNoName", { when: formatRelative(data.rate.createdAt, now) })
                : t("rate.none")}
            </p>
            <p className="rounded-xl bg-info px-3 py-2.5 text-[13px] leading-relaxed text-info-foreground">
              {t("rate.note")}
            </p>
          </Section>

          <ShippingSection
            control={control}
            register={register}
            setValue={setValue}
            err={err}
            tryOf={tryOf}
          />
        </div>

        <PaymentsSection control={control} register={register} setValue={setValue} err={err} />

        <TelegramSection
          control={control}
          register={register}
          setValue={setValue}
          err={err}
          configured={data.telegramConfigured}
        />

        <BannerSection
          control={control}
          register={register}
          setValue={setValue}
          err={err}
          targets={data.bannerTargets}
        />

        <AdminBankAccounts accounts={data.bankAccounts} />

        <AdminAccounts
          admins={data.admins}
          meId={meId}
          now={now}
          emailConfigured={data.emailConfigured}
        />
      </div>

      {dirty && (
        <div
          role="region"
          aria-label={t("bar.label")}
          className="fixed inset-x-0 bottom-16 z-40 flex flex-wrap items-center justify-between gap-3 bg-foreground px-4 py-3 text-background md:start-[232px] md:bottom-0 md:px-6"
        >
          <span>{t("bar.dirty")}</span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="default"
              variant="ghost"
              className="border border-background text-background hover:bg-white/10 hover:text-background"
              disabled={formState.isSubmitting}
              onClick={() => reset()}
            >
              {t("bar.discard")}
            </Button>
            <Button
              type="button"
              size="default"
              className="bg-background text-foreground hover:bg-muted"
              disabled={formState.isSubmitting}
              aria-busy={formState.isSubmitting || undefined}
              onClick={handleSubmit(onSave, () => toast.error(t("bar.invalid")))}
            >
              {t("bar.save")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

type SectionProps = {
  control: Control<Form, unknown, SettingsInput>;
  register: UseFormRegister<Form>;
  setValue: UseFormSetValue<Form>;
  err: (path: string) => string | undefined;
};

function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-12 shrink-0 cursor-pointer items-center"
    >
      <span
        className={cn(
          "flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200",
          checked ? "justify-end bg-primary" : "justify-start bg-input",
        )}
      >
        <span className="size-5 rounded-full bg-background" />
      </span>
    </button>
  );
}

const dirtyOpts = { shouldDirty: true, shouldValidate: false } as const;

function ShippingSection({
  control,
  register,
  setValue,
  err,
  tryOf,
}: SectionProps & { tryOf: (usd: string | undefined) => string | null }) {
  const t = useTranslations("admin.settings.shipping");
  const [mode, flatRate, freeThreshold] = useWatch({
    control,
    name: ["shipping.mode", "shipping.flatRate", "shipping.freeThreshold"],
  });
  const flatTry = tryOf(flatRate);
  const freeTry = tryOf(freeThreshold);

  return (
    <Section title={t("title")}>
      <div role="radiogroup" aria-label={t("modeLabel")} className="flex flex-wrap gap-2">
        {(["flat", "table"] as const).map((m) => {
          const on = mode === m;
          return (
            <label
              key={m}
              className={cn(
                "flex flex-[1_1_11rem] cursor-pointer items-start gap-2.5 rounded-xl p-3",
                on ? "border-2 border-primary bg-accent" : "border border-input bg-background",
              )}
            >
              <input
                type="radio"
                name="ship-mode"
                checked={on}
                onChange={() => setValue("shipping.mode", m, dirtyOpts)}
                className="mt-0.5 size-5 accent-primary"
              />
              <span className="flex flex-col">
                <span className="font-bold">{t(m)}</span>
                <span className="text-[13px] text-muted-foreground">{t(`${m}Desc`)}</span>
              </span>
            </label>
          );
        })}
      </div>
      {mode === "table" && (
        <p className="text-[13px] leading-relaxed text-muted-foreground">{t("tableNote")}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {mode === "flat" && (
          <AdminField
            id="s-flat"
            label={t("flatRate")}
            hint={flatTry ? t("inTry", { amount: flatTry }) : undefined}
            error={err("shipping.flatRate")}
          >
            <Input
              id="s-flat"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              className="h-12"
              aria-invalid={!!err("shipping.flatRate") || undefined}
              {...register("shipping.flatRate")}
            />
          </AdminField>
        )}
        <AdminField
          id="s-free"
          label={t("free")}
          hint={freeTry ? t("inTry", { amount: freeTry }) : t("freeHint")}
          error={err("shipping.freeThreshold")}
        >
          <Input
            id="s-free"
            dir="ltr"
            inputMode="decimal"
            autoComplete="off"
            className="h-12"
            aria-invalid={!!err("shipping.freeThreshold") || undefined}
            {...register("shipping.freeThreshold")}
          />
        </AdminField>
      </div>
    </Section>
  );
}

function PaymentsSection({ control, register, setValue, err }: SectionProps) {
  const t = useTranslations("admin.settings.payments");
  const payments = useWatch({ control, name: "payments" });
  const rows = [
    { key: "bank_transfer", hours: "bankHours" },
    { key: "whatsapp", hours: "whatsappHours" },
    { key: "cod", hours: null },
  ] as const;
  const rootError = err("payments.root");

  return (
    <Section title={t("title")} hint={t("hint")}>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const on = payments[row.key];
          const hoursError = row.hours ? err(`payments.${row.hours}`) : undefined;
          return (
            <li
              key={row.key}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-2.5 first:border-t-0"
            >
              <Switch
                checked={on}
                label={t("enable", { name: t(row.key) })}
                onChange={(next) => setValue(`payments.${row.key}`, next, dirtyOpts)}
              />
              <span className="flex min-w-40 flex-1 flex-col">
                <span className="font-bold">{t(row.key)}</span>
                <span className="text-[13px] text-muted-foreground">{t(`${row.key}Desc`)}</span>
              </span>
              {row.hours && (
                <span className="flex flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <label htmlFor={`h-${row.key}`} className="text-[13px] text-muted-foreground">
                      {t("hours")}
                    </label>
                    <Input
                      id={`h-${row.key}`}
                      dir="ltr"
                      inputMode="numeric"
                      placeholder={t("none")}
                      // readOnly مش disabled: react-hook-form بيشيل قيمة الحقل المعطّل وبيضل الفورم «متغيّر» بعد الحفظ
                      readOnly={!on}
                      aria-disabled={!on || undefined}
                      tabIndex={on ? undefined : -1}
                      className="h-11 w-24 read-only:bg-disabled-field read-only:text-muted-foreground"
                      aria-invalid={!!hoursError || undefined}
                      {...register(`payments.${row.hours}`)}
                    />
                  </span>
                  {hoursError && (
                    <span role="alert" className="text-[13px] text-error-foreground">
                      {hoursError}
                    </span>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {rootError && (
        <p role="alert" className="text-[13px] text-error-foreground">
          {rootError}
        </p>
      )}
    </Section>
  );
}

function TelegramSection({
  control,
  register,
  setValue,
  err,
  configured,
}: SectionProps & { configured: boolean }) {
  const t = useTranslations("admin.settings.telegram");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [chatId, newOrder, receipt] = useWatch({
    control,
    name: ["telegram.chatId", "telegram.newOrder", "telegram.receipt"],
  });
  const [testError, setTestError] = useState<string | null>(null);

  function test() {
    setTestError(null);
    startTransition(async () => {
      try {
        const result = await sendTelegramTestAction({ chatId });
        if (!result.ok) {
          const field = result.fieldErrors?.chatId;
          setTestError(
            field
              ? field.startsWith("invalid_")
                ? tv(field as never)
                : field
              : tErrors(result.code as never),
          );
          return;
        }
        toast.show(t("testSent"));
      } catch {
        setTestError(tErrors("UNKNOWN"));
      }
    });
  }

  return (
    <Section
      title={t("title")}
      aside={
        <Badge
          className={
            configured ? "bg-accent text-primary-hover" : "bg-warning text-warning-foreground"
          }
        >
          {configured ? t("connected") : t("notConnected")}
        </Badge>
      }
    >
      {!configured && (
        <p className="rounded-xl bg-warning px-3 py-2.5 text-[13px] leading-relaxed text-warning-foreground">
          {t("notConnectedHint")}
        </p>
      )}
      <AdminField
        id="s-chat"
        label={t("chatId")}
        hint={t("chatIdHint")}
        error={err("telegram.chatId") ?? testError ?? undefined}
      >
        <Input
          id="s-chat"
          dir="ltr"
          autoComplete="off"
          placeholder="-1001234567890"
          className="h-12"
          aria-invalid={!!err("telegram.chatId") || undefined}
          {...register("telegram.chatId")}
        />
      </AdminField>
      <div className="flex flex-col">
        {(
          [
            ["newOrder", newOrder],
            ["receipt", receipt],
          ] as const
        ).map(([key, on]) => (
          <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2.5">
            <Checkbox
              checked={on}
              onCheckedChange={(v) => setValue(`telegram.${key}`, v === true, dirtyOpts)}
            />
            {t(key)}
          </label>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="default"
        className="self-start"
        disabled={pending || !configured}
        aria-busy={pending || undefined}
        onClick={test}
      >
        {t("test")}
      </Button>
    </Section>
  );
}

function BannerSection({
  control,
  register,
  setValue,
  err,
  targets,
}: SectionProps & { targets: SettingsPageData["bannerTargets"] }) {
  const t = useTranslations("admin.settings.banner");
  const [enabled, target] = useWatch({ control, name: ["banner.enabled", "banner.target"] });
  const targetId =
    target.kind === "category"
      ? String(target.categoryId)
      : target.kind === "product"
        ? String(target.productId)
        : "";
  const list =
    target.kind === "category"
      ? targets.categories
      : target.kind === "product"
        ? targets.products
        : [];
  const missing = target.kind !== "all" && !list.some((x) => String(x.id) === targetId);

  function pickKind(kind: "all" | "category" | "product") {
    if (kind === "all") return setValue("banner.target", { kind }, dirtyOpts);
    const first = (kind === "category" ? targets.categories : targets.products)[0];
    const id = first ? String(first.id) : "";
    setValue(
      "banner.target",
      kind === "category" ? { kind, categoryId: id } : { kind, productId: id },
      dirtyOpts,
    );
  }

  function pickId(id: string) {
    if (target.kind === "category")
      setValue("banner.target", { kind: "category", categoryId: id }, dirtyOpts);
    if (target.kind === "product")
      setValue("banner.target", { kind: "product", productId: id }, dirtyOpts);
  }

  const text = (
    key: "badge" | "headline" | "title" | "note" | "cta",
    label: string,
    placeholder: string,
  ) => (
    <AdminField id={`b-${key}`} label={label} error={err(`banner.${key}.ar`)}>
      <Input
        id={`b-${key}`}
        placeholder={placeholder}
        className="h-12"
        aria-invalid={!!err(`banner.${key}.ar`) || undefined}
        {...register(`banner.${key}.ar`)}
      />
    </AdminField>
  );

  return (
    <Section
      title={t("title")}
      hint={t("hint")}
      aside={
        <Switch
          checked={enabled}
          label={t("enabled")}
          onChange={(next) => setValue("banner.enabled", next, dirtyOpts)}
        />
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {text("badge", t("badge"), t("badgePlaceholder"))}
        {text("headline", t("headline"), t("headlinePlaceholder"))}
        {text("title", t("titleField"), t("titlePlaceholder"))}
        {text("cta", t("cta"), t("ctaPlaceholder"))}
      </div>
      {text("note", t("note"), t("notePlaceholder"))}
      <div className="grid gap-3 sm:grid-cols-2">
        <AdminField id="b-kind" label={t("target")}>
          <select
            id="b-kind"
            className={SELECT}
            value={target.kind}
            onChange={(e) => pickKind(e.target.value as "all" | "category" | "product")}
          >
            <option value="all">{t("targetAll")}</option>
            <option value="category">{t("targetCategory")}</option>
            <option value="product">{t("targetProduct")}</option>
          </select>
        </AdminField>
        {target.kind !== "all" && (
          <AdminField
            id="b-target"
            label={target.kind === "category" ? t("pickCategory") : t("pickProduct")}
            hint={list.length === 0 ? t("noProducts") : missing ? t("missing") : undefined}
            hintTone={missing ? "warning" : undefined}
            error={err(`banner.target.${target.kind}Id`)}
          >
            <select
              id="b-target"
              className={SELECT}
              value={targetId}
              disabled={list.length === 0}
              onChange={(e) => pickId(e.target.value)}
            >
              {missing && <option value={targetId}>—</option>}
              {list.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </AdminField>
        )}
      </div>
    </Section>
  );
}
