"use client";

import { useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useWatch } from "react-hook-form";
import { ImageIcon, MonitorIcon, SmartphoneIcon, Trash2Icon } from "lucide-react";
import { AdminField } from "@/components/admin/admin-field";
import { PromoBanner } from "@/components/promo/promo-banner";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BannerTheme } from "@/db/schema";
import type { HomeBannerView } from "@/features/catalog/home";
import { prepareProductImage } from "@/features/catalog/compress-product-image";
import { bannerScheduleState, istanbulInputToIso } from "@/features/settings/banner-schedule";
import type { SettingsPageData } from "@/features/settings/server/admin-settings";
import { uploadBannerImageAction } from "@/features/settings/server/actions";
import { cn } from "@/utils/cn";
import { formatDateTime } from "@/utils/format";
import { SELECT, Section, Switch, dirtyOpts, type SectionProps } from "./settings-section";

const THEMES: { value: BannerTheme; swatch: string }[] = [
  { value: "brand", swatch: "bg-primary" },
  { value: "buy", swatch: "bg-buy" },
  { value: "sale", swatch: "bg-sale" },
  { value: "dark", swatch: "bg-foreground" },
];

/**
 * بانر الرئيسية: النصوص والهدف، الشكل (لون، محاذاة، حجم، زر)، صورة، جدولة — ومعاينة حيّة بنفس
 * مكوّن الرئيسية (`PromoBanner`) بإطار موبايل أو عريض، قبل الحفظ.
 */
export function AdminBannerSection({
  control,
  register,
  setValue,
  err,
  targets,
  initialImageUrl,
  now,
}: SectionProps & {
  targets: SettingsPageData["bannerTargets"];
  initialImageUrl: string | null;
  now: Date;
}) {
  const t = useTranslations("admin.settings.banner");
  const tHome = useTranslations("home.banner");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const b = useWatch({ control, name: "banner" });
  const [device, setDevice] = useState<"mobile" | "wide">("mobile");
  // مفتاح ← رابط عام (الصورة المحفوظة + اللي انرفعت بهالصفحة)
  const [urls, setUrls] = useState<Record<string, string>>(() =>
    b.imageKey && initialImageUrl ? { [b.imageKey]: initialImageUrl } : {},
  );
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const target = b.target;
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
  const imageUrl = b.imageKey ? (urls[b.imageKey] ?? null) : null;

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

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    try {
      const prepared = await prepareProductImage(file);
      if (!prepared.ok) {
        toast.error(
          prepared.code === "UNREADABLE" ? t("imageUnreadable") : tErrors("IMAGE_TOO_LARGE"),
        );
        return;
      }
      const data = new FormData();
      data.set("file", prepared.file);
      const result = await uploadBannerImageAction(data);
      if (!result.ok) {
        toast.error(tErrors(result.code as never));
        return;
      }
      setUrls((u) => ({ ...u, [result.data.key]: result.data.url }));
      setValue("banner.imageKey", result.data.key, dirtyOpts);
    } catch {
      toast.error(tErrors("UNKNOWN"));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  // المعاينة: النص الفاضي بياخد الـ placeholder حتى يبيّن الشكل
  const text = (v: { ar?: string } | undefined) => v?.ar?.trim() || null;
  const view: HomeBannerView = {
    badge: text(b.badge),
    headline: text(b.headline),
    title: text(b.title) ?? t("titlePlaceholder"),
    note: text(b.note),
    cta: text(b.cta) ?? t("ctaPlaceholder"),
    href: missing ? null : "/products",
    theme: b.theme ?? "brand",
    align: b.align ?? "start",
    size: b.size ?? "compact",
    button: b.button ?? "light",
    image: imageUrl ? { url: imageUrl, layout: b.imageLayout ?? "background" } : null,
  };

  const startsIso = b.startsAt ? istanbulInputToIso(b.startsAt) : null;
  const endsIso = b.endsAt ? istanbulInputToIso(b.endsAt) : null;
  const schedule = bannerScheduleState({ startsAt: startsIso, endsAt: endsIso }, now);
  const state = !b.enabled
    ? { tone: "muted", text: t("stateHidden") }
    : schedule === "scheduled"
      ? {
          tone: "warning",
          text: t("stateScheduled", { when: formatDateTime(new Date(startsIso!)) }),
        }
      : schedule === "ended"
        ? { tone: "warning", text: t("stateEnded", { when: formatDateTime(new Date(endsIso!)) }) }
        : { tone: "ok", text: t("stateLive") };

  const field = (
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
      className="xl:col-span-2"
      title={t("title")}
      hint={t("hint")}
      aside={
        <Switch
          checked={b.enabled}
          label={t("enabled")}
          onChange={(next) => setValue("banner.enabled", next, dirtyOpts)}
        />
      }
    >
      {/* المعاينة */}
      <div className="flex flex-col gap-2.5 rounded-xl bg-admin-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-sm font-bold">{t("preview")}</span>
            <span className="text-[13px] text-muted-foreground">{t("previewHint")}</span>
          </div>
          <div
            role="radiogroup"
            aria-label={t("device")}
            className="flex rounded-full border border-input bg-background p-0.5"
          >
            {(
              [
                ["mobile", SmartphoneIcon],
                ["wide", MonitorIcon],
              ] as const
            ).map(([d, Icon]) => (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={device === d}
                onClick={() => setDevice(d)}
                className={cn(
                  "flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm",
                  device === d
                    ? "bg-primary font-bold text-primary-foreground"
                    : "text-foreground-soft",
                )}
              >
                <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
                {t(d)}
              </button>
            ))}
          </div>
        </div>
        <div
          className={cn(
            "mx-auto w-full rounded-xl bg-secondary py-3 shadow-sm transition-[max-width] duration-300",
            device === "mobile" ? "max-w-[375px] px-3" : "max-w-full px-4",
            !b.enabled && "opacity-60",
          )}
        >
          <PromoBanner banner={view} label={tHome("label")} preview />
        </div>
        <p
          role="status"
          className={cn(
            "text-[13px]",
            state.tone === "warning" && "text-warning-foreground",
            state.tone === "muted" && "text-muted-foreground",
            state.tone === "ok" && "text-primary-hover",
          )}
        >
          {state.text}
          {b.enabled && missing && ` ${t("stateNoTarget")}`}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* النصوص والهدف */}
        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="mb-2 text-[15px] font-bold">{t("content")}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("badge", t("badge"), t("badgePlaceholder"))}
            {field("headline", t("headline"), t("headlinePlaceholder"))}
            {field("title", t("titleField"), t("titlePlaceholder"))}
            {field("cta", t("cta"), t("ctaPlaceholder"))}
          </div>
          {field("note", t("note"), t("notePlaceholder"))}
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
        </fieldset>

        <div className="flex min-w-0 flex-col gap-5">
          {/* الشكل */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[15px] font-bold">{t("look")}</legend>
            <Choice
              label={t("theme")}
              name="b-theme"
              value={b.theme ?? "brand"}
              options={THEMES.map((th) => ({
                value: th.value,
                label: t(`themes.${th.value}`),
                icon: (
                  <span
                    aria-hidden="true"
                    className={cn("size-4 rounded-full ring-1 ring-black/10", th.swatch)}
                  />
                ),
              }))}
              onChange={(v) => setValue("banner.theme", v, dirtyOpts)}
            />
            {imageUrl && (b.imageLayout ?? "background") === "background" && (
              <p className="-mt-1 text-[13px] text-muted-foreground">{t("imageThemeNote")}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Choice
                label={t("align")}
                name="b-align"
                value={b.align ?? "start"}
                options={(["start", "center"] as const).map((v) => ({
                  value: v,
                  label: t(`aligns.${v}`),
                }))}
                onChange={(v) => setValue("banner.align", v, dirtyOpts)}
              />
              <Choice
                label={t("size")}
                name="b-size"
                value={b.size ?? "compact"}
                options={(["compact", "large"] as const).map((v) => ({
                  value: v,
                  label: t(`sizes.${v}`),
                }))}
                onChange={(v) => setValue("banner.size", v, dirtyOpts)}
              />
              <Choice
                label={t("button")}
                name="b-button"
                value={b.button ?? "light"}
                options={(["light", "buy"] as const).map((v) => ({
                  value: v,
                  label: t(`buttons.${v}`),
                }))}
                onChange={(v) => setValue("banner.button", v, dirtyOpts)}
              />
            </div>
          </fieldset>

          {/* الصورة */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-[15px] font-bold">{t("image")}</legend>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{t("imageHint")}</p>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="default"
                disabled={uploading}
                aria-busy={uploading || undefined}
                onClick={() => fileInput.current?.click()}
              >
                <ImageIcon className="size-5" aria-hidden="true" />
                {uploading ? t("imageUploading") : imageUrl ? t("imageReplace") : t("imagePick")}
              </Button>
              {b.imageKey && (
                <Button
                  type="button"
                  variant="neutral"
                  size="default"
                  disabled={uploading}
                  onClick={() => setValue("banner.imageKey", "", dirtyOpts)}
                >
                  <Trash2Icon className="size-5" aria-hidden="true" />
                  {t("imageRemove")}
                </Button>
              )}
            </div>
            {b.imageKey && (
              <Choice
                label={t("imageLayout")}
                name="b-image-layout"
                value={b.imageLayout ?? "background"}
                options={(["background", "side"] as const).map((v) => ({
                  value: v,
                  label: t(`imageLayouts.${v}`),
                }))}
                onChange={(v) => setValue("banner.imageLayout", v, dirtyOpts)}
              />
            )}
          </fieldset>

          {/* الجدولة */}
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-[15px] font-bold">{t("schedule")}</legend>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{t("scheduleHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["startsAt", "endsAt"] as const).map((key) => (
                <AdminField key={key} id={`b-${key}`} label={t(key)} error={err(`banner.${key}`)}>
                  <div className="flex gap-2">
                    <Input
                      id={`b-${key}`}
                      type="datetime-local"
                      dir="ltr"
                      className="h-12 min-w-0 flex-1"
                      aria-invalid={!!err(`banner.${key}`) || undefined}
                      {...register(`banner.${key}`)}
                    />
                    {b[key] && (
                      <Button
                        type="button"
                        variant="neutral"
                        size="default"
                        className="h-12"
                        onClick={() => setValue(`banner.${key}`, "", dirtyOpts)}
                      >
                        {t("clear")}
                      </Button>
                    )}
                  </div>
                </AdminField>
              ))}
            </div>
          </fieldset>
        </div>
      </div>
    </Section>
  );
}

/** خيارات بشكل أزرار (radio group) — اللون والمحاذاة والحجم والزر ومكان الصورة */
function Choice<T extends string>({
  label,
  name,
  value,
  options,
  onChange,
}: {
  label: string;
  name: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-bold">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <label
              key={o.value}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm transition-colors has-focus-visible:border-ring",
                on
                  ? "border-primary bg-accent font-bold text-primary-hover"
                  : "border-input bg-background text-foreground-soft hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={on}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {o.icon}
              {o.label}
            </label>
          );
        })}
      </div>
    </div>
  );
}
