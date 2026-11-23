"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  useFieldArray,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormRegister,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { InfoIcon, MapPinIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { AdminField } from "@/components/admin/admin-field";
import { Section } from "@/components/admin/admin-section";
import { useToast } from "@/components/states/toast";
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
import { Link, useRouter } from "@/i18n/navigation";
import { formatTry } from "@/utils/format";
import { parseUsdCents, usdCentsToTry } from "@/utils/money";
import {
  MAX_TIERS,
  MAX_ZONES,
  shippingFormSchema,
  type ShippingFormInput,
  type ShippingInput,
} from "../schemas";
import { saveShippingAction } from "../server/actions";
import type { ShippingPageData } from "../server/shipping";

type Form = ShippingFormInput;
type Province = ShippingPageData["provinces"][number];

const dirtyOpts = { shouldDirty: true } as const;

/** رسالة الخطأ بمسار متداخل ("zones.1.prices.2") */
function errorAt(errors: unknown, path: string): string | undefined {
  let node: unknown = errors;
  for (const key of path.split(".")) node = (node as Record<string, unknown> | undefined)?.[key];
  return (node as { message?: string } | undefined)?.message;
}

const provinceLabel = (p: Province) => (p.nameAr ? `${p.nameAr} — ${p.name}` : p.name);

/**
 * جدول الشحن (`/admin/settings/shipping`): شرائح الوزن، المناطق بأسعارها وولاياتها — فورم واحد
 * بشريط «حفظ التغييرات» متل صفحة الإعدادات. الحفظ بيطلب كل الولايات بمنطقة.
 */
export function AdminShippingPage({ data }: { data: ShippingPageData }) {
  const t = useTranslations("admin.shipping");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const defaults: Form = useMemo(
    () => ({
      limits: data.limits.map((value) => ({ value })),
      zones: data.zones.map((z) => ({ ...z, prices: [...z.prices] })),
    }),
    [data],
  );
  const form = useForm<Form, unknown, ShippingInput>({
    resolver: zodResolver(shippingFormSchema),
    defaultValues: defaults,
  });
  const { register, control, formState, reset, setError, getValues, setValue, handleSubmit } = form;
  const limits = useFieldArray({ control, name: "limits" });
  const zones = useFieldArray({ control, name: "zones" });
  const [limitValues, zoneValues] = useWatch({ control, name: ["limits", "zones"] });
  const dirty = formState.isDirty;
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;
  const err = (path: string) => msg(errorAt(formState.errors, path));

  /** اسم كل شريحة من الحدود: «حتى 2»، «2 – 5»، «أكثر من 10» */
  const tierLabels = useMemo(() => {
    const values = (limitValues ?? []).map((l) => l.value.trim() || "…");
    if (values.length === 0) return [t("tiers.all")];
    return [
      ...values.map((max, i) =>
        i === 0 ? t("tiers.upTo", { max }) : t("tiers.between", { min: values[i - 1]!, max }),
      ),
      t("tiers.over", { min: values[values.length - 1]! }),
    ];
  }, [limitValues, t]);

  const zoneOfProvince = useMemo(() => {
    const map = new Map<number, number>();
    (zoneValues ?? []).forEach((z, i) => z.provinceIds.forEach((id) => map.set(id, i)));
    return map;
  }, [zoneValues]);
  const unassigned = data.provinces.filter((p) => !zoneOfProvince.has(p.id));

  const tryOf = (usd: string | undefined) => {
    if (!data.usdToTry || !usd) return null;
    const cents = parseUsdCents(usd);
    return cents === null ? null : formatTry(usdCentsToTry(cents, data.usdToTry));
  };

  // شريحة جديدة قبل المفتوحة: حد جديد بالآخر، وخانة سعر فاضية بمكانها بكل منطقة
  function addTier() {
    const last = Number((limitValues?.at(-1)?.value ?? "0").replace(",", ".")) || 0;
    const at = limits.fields.length;
    limits.append({ value: String(last + 5) });
    getValues("zones").forEach((z, i) => {
      const prices = [...z.prices];
      prices.splice(at, 0, "");
      setValue(`zones.${i}.prices`, prices, dirtyOpts);
    });
  }

  // حذف الحد i بيدمج الشريحة i بالجاية — سعر الجاية بيضل
  function removeTier(i: number) {
    limits.remove(i);
    getValues("zones").forEach((z, zi) => {
      const prices = [...z.prices];
      prices.splice(i, 1);
      setValue(`zones.${zi}.prices`, prices, dirtyOpts);
    });
  }

  function addZone() {
    zones.append({
      name: "",
      prices: Array(limits.fields.length + 1).fill(""),
      provinceIds: [],
    });
  }

  function setProvinces(zoneIndex: number, ids: number[]) {
    const chosen = new Set(ids);
    getValues("zones").forEach((z, i) => {
      const next =
        i === zoneIndex
          ? [...chosen].sort((a, b) => a - b)
          : z.provinceIds.filter((id) => !chosen.has(id));
      if (i === zoneIndex || next.length !== z.provinceIds.length) {
        setValue(`zones.${i}.provinceIds`, next, dirtyOpts);
      }
    });
  }

  async function onSave() {
    try {
      const values = getValues();
      const result = await saveShippingAction(values);
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          setError(path as FieldPath<Form>, { message });
        }
        if (result.fieldErrors) toast.error(t("bar.invalid"));
        else toast.error(tErrors(result.code as never, (result.details ?? {}) as never));
        return;
      }
      reset(values);
      toast.show(t("bar.saved"));
      router.refresh();
    } catch {
      toast.error(tErrors("UNKNOWN"));
    }
  }

  return (
    <div className="flex flex-col gap-4 px-3 pt-3 pb-28 md:max-w-4xl md:px-6 md:pt-4">
      {data.mode === "flat" && (
        <p className="flex items-start gap-2 rounded-lg bg-info p-3 text-sm leading-relaxed text-info-foreground">
          <InfoIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>
            {t.rich("flatNotice", {
              link: (chunks) => (
                <Link href="/admin/settings" className="font-bold underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </p>
      )}

      <Section title={t("tiers.title")} hint={t("tiers.hint")}>
        <ol className="flex flex-col gap-2">
          {limits.fields.map((field, i) => (
            <li key={field.id} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <AdminField
                  id={`tier-${i}`}
                  label={tierLabels[i]}
                  hint={i === 0 ? t("tiers.limitHint") : undefined}
                  error={err(`limits.${i}.value`)}
                >
                  <Input
                    id={`tier-${i}`}
                    dir="ltr"
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-12"
                    aria-invalid={!!err(`limits.${i}.value`) || undefined}
                    {...register(`limits.${i}.value`)}
                  />
                </AdminField>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="mt-7 shrink-0"
                aria-label={t("tiers.remove", { n: i + 1 })}
                onClick={() => removeTier(i)}
              >
                <Trash2Icon className="size-5" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
        <p className="text-[13px] text-muted-foreground">{tierLabels.at(-1)}</p>
        {limits.fields.length < MAX_TIERS - 1 && (
          <Button
            type="button"
            variant="outline"
            size="default"
            className="w-fit"
            onClick={addTier}
          >
            <PlusIcon className="size-5" aria-hidden="true" />
            {t("tiers.add")}
          </Button>
        )}
      </Section>

      {unassigned.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg bg-warning p-3 text-sm leading-relaxed text-warning-foreground"
        >
          <TriangleAlertIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>
            {t("unassigned", { count: unassigned.length })}{" "}
            <span className="text-foreground-soft">
              {unassigned
                .slice(0, 6)
                .map((p) => p.nameAr ?? p.name)
                .join("، ")}
              {unassigned.length > 6 && "…"}
            </span>
          </span>
        </div>
      )}

      {zones.fields.map((field, z) => (
        <ZoneCard
          key={field.id}
          index={z}
          control={control}
          register={register}
          err={err}
          tierLabels={tierLabels}
          provinces={data.provinces}
          tryOf={tryOf}
          canRemove={zones.fields.length > 1}
          onRemove={() => zones.remove(z)}
          onPick={() => setPicking(z)}
        />
      ))}
      {err("zones") && (
        <p role="alert" className="text-sm text-error-foreground">
          {err("zones")}
        </p>
      )}
      {zones.fields.length < MAX_ZONES && (
        <Button type="button" variant="outline" size="default" className="w-fit" onClick={addZone}>
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("zones.add")}
        </Button>
      )}

      {picking !== null && zoneValues?.[picking] && (
        <ProvincePicker
          zoneName={zoneValues[picking]!.name || t("zones.untitled", { n: picking + 1 })}
          provinces={data.provinces}
          selected={zoneValues[picking]!.provinceIds}
          zoneNameOf={(id) => {
            const i = zoneOfProvince.get(id);
            return i === undefined || i === picking
              ? null
              : zoneValues[i]?.name || t("zones.untitled", { n: i + 1 });
          }}
          onClose={() => setPicking(null)}
          onApply={(ids) => {
            setProvinces(picking, ids);
            setPicking(null);
          }}
        />
      )}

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

function ZoneCard({
  index,
  control,
  register,
  err,
  tierLabels,
  provinces,
  tryOf,
  canRemove,
  onRemove,
  onPick,
}: {
  index: number;
  control: Control<Form, unknown, ShippingInput>;
  register: UseFormRegister<Form>;
  err: (path: string) => string | undefined;
  tierLabels: string[];
  provinces: Province[];
  tryOf: (usd: string | undefined) => string | null;
  canRemove: boolean;
  onRemove: () => void;
  onPick: () => void;
}) {
  const t = useTranslations("admin.shipping");
  const [name, prices, provinceIds] = useWatch({
    control,
    name: [`zones.${index}.name`, `zones.${index}.prices`, `zones.${index}.provinceIds`],
  });
  const title = name?.trim() || t("zones.untitled", { n: index + 1 });
  const chosen = provinces.filter((p) => provinceIds?.includes(p.id));

  return (
    <Section
      title={title}
      aside={
        canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 text-destructive hover:text-error-foreground"
            aria-label={t("zones.remove", { name: title })}
            onClick={onRemove}
          >
            <Trash2Icon className="size-5" aria-hidden="true" />
          </Button>
        )
      }
    >
      <AdminField
        id={`zone-${index}-name`}
        label={t("zones.name")}
        error={err(`zones.${index}.name`)}
      >
        <Input
          id={`zone-${index}-name`}
          autoComplete="off"
          className="h-12"
          aria-invalid={!!err(`zones.${index}.name`) || undefined}
          {...register(`zones.${index}.name`)}
        />
      </AdminField>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-bold">{t("zones.prices")}</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tierLabels.map((label, p) => {
            const id = `zone-${index}-price-${p}`;
            const path = `zones.${index}.prices.${p}` as const;
            const preview = tryOf(prices?.[p]);
            return (
              <AdminField
                key={p}
                id={id}
                label={label}
                hint={preview ? t("inTry", { amount: preview }) : undefined}
                error={err(path)}
              >
                <Input
                  id={id}
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="$"
                  className="h-12"
                  aria-invalid={!!err(path) || undefined}
                  {...register(path)}
                />
              </AdminField>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-bold">
            <MapPinIcon className="size-[18px] text-primary" aria-hidden="true" />
            {t("zones.provinces", { count: chosen.length })}
          </span>
          <Button type="button" variant="outline" size="default" onClick={onPick}>
            {t("zones.pick")}
          </Button>
        </div>
        {chosen.length > 0 && (
          <p className="text-[13px] leading-relaxed text-foreground-soft">
            {chosen
              .slice(0, 12)
              .map((p) => p.nameAr ?? p.name)
              .join("، ")}
            {chosen.length > 12 && ` ${t("zones.more", { count: chosen.length - 12 })}`}
          </p>
        )}
        {err(`zones.${index}.provinceIds`) && (
          <p role="alert" className="text-sm text-error-foreground">
            {err(`zones.${index}.provinceIds`)}
          </p>
        )}
      </div>
    </Section>
  );
}

/** اختيار ولايات المنطقة: بحث + قائمة الـ 81؛ اختيار ولاية بمنطقة تانية بينقلها لهون */
function ProvincePicker({
  zoneName,
  provinces,
  selected,
  zoneNameOf,
  onClose,
  onApply,
}: {
  zoneName: string;
  provinces: Province[];
  selected: number[];
  zoneNameOf: (id: number) => string | null;
  onClose: () => void;
  onApply: (ids: number[]) => void;
}) {
  const t = useTranslations("admin.shipping.picker");
  const [ids, setIds] = useState(() => new Set(selected));
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase("tr");
  const shown = q
    ? provinces.filter(
        (p) =>
          p.name.toLocaleLowerCase("tr").includes(q) || (p.nameAr ?? "").includes(query.trim()),
      )
    : provinces;

  const toggle = (id: number) =>
    setIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("close")} className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <DialogHeader>
          <DialogTitle className="pe-10">{t("title", { name: zoneName })}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          className="h-11"
        />
        <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {shown.map((p) => {
            const other = zoneNameOf(p.id);
            return (
              <li key={p.id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={ids.has(p.id)}
                    onChange={() => toggle(p.id)}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm">{provinceLabel(p)}</span>
                    {other && !ids.has(p.id) && (
                      <span className="text-xs text-muted-foreground">
                        {t("inZone", { name: other })}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
          {shown.length === 0 && (
            <li className="py-6 text-center text-sm text-muted-foreground">{t("none")}</li>
          )}
        </ul>
        <DialogFooter>
          <Button type="button" variant="neutral" size="default" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="button" size="default" onClick={() => onApply([...ids])}>
            {t("apply", { count: ids.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
