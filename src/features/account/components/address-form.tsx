"use client";

import { useId, type ReactNode } from "react";
import { get, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { LoaderCircleIcon } from "lucide-react";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  saveAddressSchema,
  type SaveAddressFormInput,
  type SaveAddressInput,
} from "@/features/account/schemas";
import type { SavedAddress } from "@/features/account/server/account";
import { saveAddressAction } from "@/features/account/server/actions";
import type { CheckoutProvince } from "@/features/checkout/server/checkout-page";
import { cn } from "@/utils/cn";

const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-disabled-field aria-invalid:border-destructive";

/** E.164 التركي ← الرقم المحلي بالحقل (بعد +90) */
function localPhone(e164: string) {
  return e164.startsWith("+90") ? e164.slice(3) : e164;
}

/**
 * إضافة / تعديل عنوان بالحساب — نفس حقول عنوان الـ checkout (`addressFieldsSchema`) + المستلم.
 * `saveAddressSchema` نفسه تبع الـ action؛ أخطاء السيرفر (`fieldErrors`، `errors.<CODE>`) بالفورم.
 */
export function AddressForm({
  address,
  provinces,
  canBeDefault,
  onSaved,
  onCancel,
}: {
  address: SavedAddress | null;
  provinces: CheckoutProvince[];
  /** false ← العنوان الافتراضي نفسه (أو الأول): ما في خيار */
  canBeDefault: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("account.addressForm");
  const tErrors = useTranslations("errors");
  const tv = useTranslations("validation");
  const formId = useId();

  const form = useForm<SaveAddressFormInput, unknown, SaveAddressInput>({
    resolver: zodResolver(saveAddressSchema),
    defaultValues: address
      ? {
          id: address.id,
          label: address.label ?? "",
          fullName: address.fullName,
          phone: localPhone(address.phone),
          provinceId: address.provinceId,
          districtId: address.districtId,
          neighborhood: address.neighborhood,
          street: address.street,
          buildingNo: address.buildingNo,
          apartmentNo: address.apartmentNo ?? "",
          isDefault: false,
        }
      : {
          label: "",
          fullName: "",
          phone: "",
          provinceId: undefined as unknown as number,
          districtId: undefined as unknown as number,
          neighborhood: "",
          street: "",
          buildingNo: "",
          apartmentNo: "",
          isDefault: false,
        },
  });
  const { errors, isSubmitting } = form.formState;
  const provinceId = useWatch({ control: form.control, name: "provinceId" });
  const province = provinces.find((p) => p.id === provinceId);
  const isDefault = useWatch({ control: form.control, name: "isDefault" });

  async function onSubmit(values: SaveAddressInput) {
    let result: Awaited<ReturnType<typeof saveAddressAction>>;
    try {
      result = await saveAddressAction(values);
    } catch {
      form.setError("root", { message: tErrors("UNKNOWN") });
      return;
    }
    if (result.ok) {
      onSaved();
      return;
    }
    for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
      form.setError(path as keyof SaveAddressFormInput, { message });
    }
    if (result.code === "DISTRICT_MISMATCH") {
      form.setError("districtId", { message: tErrors(result.code) });
      return;
    }
    form.setError("root", { message: tErrors(result.code) });
  }

  const id = (name: string) => `${formId}-${name}`;
  const message = (name: keyof SaveAddressFormInput) => {
    const error = get(errors, name) as { message?: string } | undefined;
    if (!error) return undefined;
    const m = error.message;
    return m ? (tv.has(m as never) ? tv(m as never) : m) : tErrors("INVALID_INPUT");
  };

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex flex-col gap-3"
      aria-busy={isSubmitting || undefined}
    >
      {errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>}

      <Field id={id("label")} label={t("label")} error={message("label")}>
        {(aria) => (
          <Input
            {...aria}
            dir="auto"
            placeholder={t("labelPlaceholder")}
            {...form.register("label")}
          />
        )}
      </Field>
      <Field id={id("fullName")} label={t("fullName")} error={message("fullName")}>
        {(aria) => <Input {...aria} autoComplete="name" {...form.register("fullName")} />}
      </Field>
      <Field id={id("phone")} label={t("phone")} error={message("phone")}>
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
              {...form.register("phone")}
            />
          </div>
        )}
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id={id("provinceId")} label={t("province")} error={message("provinceId")}>
          {(aria) => (
            <select
              {...aria}
              className={SELECT}
              {...form.register("provinceId", {
                setValueAs: (v: string | number) => (v === "" ? undefined : Number(v)),
                onChange: () => form.setValue("districtId", undefined as unknown as number),
              })}
            >
              <option value="">{t("choose")}</option>
              {provinces.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id={id("districtId")} label={t("district")} error={message("districtId")}>
          {(aria) => (
            <select
              {...aria}
              disabled={!province}
              className={SELECT}
              {...form.register("districtId", {
                setValueAs: (v: string | number) => (v === "" ? undefined : Number(v)),
              })}
            >
              <option value="">{province ? t("choose") : t("chooseProvinceFirst")}</option>
              {province?.districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field id={id("neighborhood")} label={t("neighborhood")} error={message("neighborhood")}>
        {(aria) => <Input {...aria} dir="auto" {...form.register("neighborhood")} />}
      </Field>
      <Field id={id("street")} label={t("street")} error={message("street")}>
        {(aria) => (
          <Input {...aria} dir="auto" autoComplete="address-line1" {...form.register("street")} />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id={id("buildingNo")} label={t("buildingNo")} error={message("buildingNo")}>
          {(aria) => <Input {...aria} dir="auto" {...form.register("buildingNo")} />}
        </Field>
        <Field id={id("apartmentNo")} label={t("apartmentNo")} error={message("apartmentNo")}>
          {(aria) => <Input {...aria} dir="auto" {...form.register("apartmentNo")} />}
        </Field>
      </div>

      {canBeDefault && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={isDefault === true}
            onCheckedChange={(checked) => form.setValue("isDefault", checked === true)}
            className="size-[22px]"
          />
          {t("isDefault")}
        </label>
      )}

      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Button type="submit" disabled={isSubmitting} className="sm:flex-1">
          {isSubmitting && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
          {isSubmitting ? t("saving") : t("save")}
        </Button>
        <Button type="button" variant="neutral" onClick={onCancel} disabled={isSubmitting}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

type AriaProps = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: (aria: AriaProps) => ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? `${id}-error` : undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="text-caption text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
