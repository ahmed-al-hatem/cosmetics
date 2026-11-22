"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Controller, get, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CircleAlertIcon,
  LoaderCircleIcon,
  ShoppingCartIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { BuyBar } from "@/components/layout/buy-bar";
import { CurrencyOnly } from "@/components/price/currency-only";
import { useTurnstile } from "@/components/security/turnstile";
import { Banner } from "@/components/states/banner";
import { EmptyState } from "@/components/states/empty-state";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { addressLines } from "@/features/account/address";
import { MAX_ADDRESSES } from "@/features/account/errors";
import { type CheckoutAccount, getCheckoutAccountAction } from "@/features/account/server/actions";
import { useCartActions, useCartHydrated, useCartItems } from "@/features/cart/hooks";
import type { PricedCart } from "@/features/cart/server/price-cart";
import { useCartPricing } from "@/features/cart/use-cart-pricing";
import {
  checkoutSchema,
  type CheckoutFormInput,
  type CheckoutInput,
} from "@/features/checkout/schemas";
import type { CheckoutOptions } from "@/features/checkout/server/checkout-page";
import type { SavedAddress } from "@/features/account/server/account";
import type { OutOfStockLine } from "@/features/orders/server/pricing";
import { saveLastOrderToken } from "@/features/orders/last-order";
import { createOrderAction } from "@/features/orders/server/actions";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry, formatUsdCents } from "@/utils/format";
import { ConsentText } from "./consent-text";

type Path = FieldPath<CheckoutFormInput>;

/** ترتيب الحقول على الصفحة — "اعرض الأول" بيروح لأول واحد فيه خطأ */
const FIELD_ORDER = [
  "customer.fullName",
  "customer.phone",
  "address.addressId",
  "address.fields.provinceId",
  "address.fields.districtId",
  "address.fields.neighborhood",
  "address.fields.street",
  "address.fields.buildingNo",
  "address.fields.apartmentNo",
  "paymentMethod",
  "acceptTerms",
] as const satisfies readonly Path[];

type FieldName = (typeof FIELD_ORDER)[number];

/** مفتاح الرسالة تحت `checkout.fieldErrors` (رسالة لكل حقل، متل التصميم — مش نص Zod العام) */
function messageKey(path: FieldName) {
  return path === "acceptTerms" ? "consent" : (path.split(".").pop() as string);
}

type AlertState =
  | { kind: "price"; oldTotal: number; newTotal: number }
  | { kind: "stock"; gone: boolean; names: string[] };

/** مبلغ بالعملتين — الظاهر حسب زر العملة (CSS) */
function Money({ tryAmount, usdCents }: { tryAmount: number; usdCents: number }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <CurrencyOnly currency="TRY">{formatTry(tryAmount)}</CurrencyOnly>
      <CurrencyOnly currency="USD">{formatUsdCents(usdCents)}</CurrencyOnly>
    </span>
  );
}

const CHOICE =
  "flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-background p-3 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:ring-1 has-[:checked]:ring-primary";

const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-disabled-field aria-invalid:border-destructive";

/**
 * صفحة إتمام الطلب — S-Checkout / S-Errors / S-Alert. فورم واحد بتلات أقسام (التواصل، العنوان،
 * الدفع) بـ react-hook-form و `checkoutSchema` نفسه تبع `createOrderAction`.
 *
 * - الملخص من `priceCartAction` مع الولاية المختارة: نفس `quoteShipping` تبع createOrder، فالشحن
 *   الظاهر = المخزّن. الإجمالي الظاهر بينبعت `expectedTotalTry` (مقارنة بس) ← `PRICE_CHANGED`
 *   بنافذة تنبيه، والزبون بيأكّد بالإجمالي الجديد.
 * - `idempotencyKey` واحد لكل زيارة للصفحة: ضغطتين أو إعادة بعد انقطاع ← نفس الطلب.
 * - `OUT_OF_STOCK` / `PRODUCT_UNAVAILABLE` ← `applyReduced` على السلة + نافذة تنبيه للسلة.
 * - `items` و `idempotencyKey` و `turnstileToken` قيم مخفية بالفورم حتى الـ schema يتحقق منها كلها؛
 *   التوكن الحقيقي من Turnstile لحظة الإرسال.
 */
export function CheckoutForm({
  options,
  turnstileSiteKey,
}: {
  options: CheckoutOptions;
  turnstileSiteKey: string;
}) {
  const t = useTranslations("checkout");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const hydrated = useCartHydrated();
  const items = useCartItems();
  const { applyReduced, clear } = useCartActions();
  const turnstile = useTurnstile(turnstileSiteKey, locale);
  const formId = useId();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [alert, setAlert] = useState<AlertState | null>(null);
  const [done, setDone] = useState(false);
  /** الإجمالي اللي وافق عليه الزبون بنافذة "تغيّر الإجمالي" — بيتبعت بدل الظاهر مرة وحدة */
  const acceptedTotal = useRef<number | null>(null);
  /** الحساب (مسجّل دخول؟ وعناوينه) — الصفحة ● فبيجي من action بعد التحميل. null = لسا */
  const [account, setAccount] = useState<CheckoutAccount | null>(null);

  const defaultMethod = options.paymentMethods[0]?.method;
  const form = useForm<CheckoutFormInput, unknown, CheckoutInput>({
    resolver: zodResolver(checkoutSchema),
    shouldFocusError: true,
    defaultValues: {
      idempotencyKey,
      turnstileToken: "pending",
      items: [],
      paymentMethod: defaultMethod,
      customer: { fullName: "", phone: "" },
      address: {
        kind: "new",
        fields: {
          provinceId: undefined as unknown as number,
          districtId: undefined as unknown as number,
          neighborhood: "",
          street: "",
          buildingNo: "",
          apartmentNo: "",
        },
        saveToAccount: false,
      },
      acceptTerms: false as unknown as true,
      acceptKvkk: false as unknown as true,
    },
  });
  const { errors, isSubmitting } = form.formState;

  const addressKind = useWatch({ control: form.control, name: "address.kind" });
  const addressId = useWatch({ control: form.control, name: "address.addressId" });
  const provinceId = useWatch({ control: form.control, name: "address.fields.provinceId" });
  const province = options.provinces.find((p) => p.id === provinceId);
  const savedAddresses = account?.signedIn ? account.addresses : [];
  const savedAddress =
    addressKind === "saved" ? savedAddresses.find((a) => a.id === addressId) : undefined;
  // الشحن حسب ولاية العنوان المختار (المحفوظ أو الجديد)
  const pricing = useCartPricing(
    hydrated ? items : null,
    addressKind === "saved" ? savedAddress?.provinceId : province?.id,
  );

  /** عنوان محفوظ: الاسم والهاتف منه إذا حقول التواصل فاضية */
  function chooseSaved(address: SavedAddress) {
    form.setValue("address.kind", "saved");
    form.setValue("address.addressId", address.id, {
      shouldValidate: form.formState.isSubmitted,
    });
    if (!form.getValues("customer.fullName")) form.setValue("customer.fullName", address.fullName);
    if (!form.getValues("customer.phone")) {
      form.setValue(
        "customer.phone",
        address.phone.startsWith("+90") ? address.phone.slice(3) : address.phone,
      );
    }
  }

  function chooseNew() {
    form.setValue("address.kind", "new");
    form.clearErrors("address.addressId");
  }

  // عناوين الحساب مرة وحدة عند التحميل: الافتراضي (الأول) مختار
  const chooseSavedRef = useRef(chooseSaved);
  chooseSavedRef.current = chooseSaved;
  useEffect(() => {
    let active = true;
    getCheckoutAccountAction()
      .then((result) => {
        if (!active) return;
        setAccount(result);
        const first = result.signedIn ? result.addresses[0] : undefined;
        if (first) chooseSavedRef.current(first);
      })
      // الشبكة — الـ checkout كضيف شغّال
      .catch(() => active && setAccount({ signedIn: false }));
    return () => {
      active = false;
    };
  }, []);

  // البنود من الـ store (المصدر الوحيد) — بالفورم بس حتى الـ schema يتحقق منها
  useEffect(() => {
    form.setValue("items", items);
  }, [form, items]);

  const busy = isSubmitting || done;

  if (!hydrated) return <CheckoutSkeleton label={t("loading")} />;

  if (items.length === 0 && !done) {
    return (
      <EmptyState
        as="h1"
        icon={ShoppingCartIcon}
        title={t("empty.title")}
        description={t("empty.description")}
        action={
          <Link href="/products" className={buttonVariants({ size: "lg" })}>
            {t("empty.action")}
          </Link>
        }
      />
    );
  }

  const cart = pricing.data;
  const names = new Map(
    cart?.lines.map((l) => [l.variantId, l.label ? `${l.name} (${l.label})` : l.name]),
  );
  const fieldErrors = FIELD_ORDER.filter(
    (name) => get(errors, name) || (name === "acceptTerms" && errors.acceptKvkk),
  );
  const noMethods = options.paymentMethods.length === 0;
  const blocked = noMethods || pricing.status !== "ready" || !cart;

  function focusFirst() {
    const first = fieldErrors[0];
    if (first) form.setFocus(first, { shouldSelect: false });
  }

  function showStockAlert(outOfStock: OutOfStockLine[], unavailable: number[]) {
    applyReduced(outOfStock, unavailable);
    const changed = [...outOfStock.map((o) => o.variantId), ...unavailable];
    setAlert({
      kind: "stock",
      gone: unavailable.length > 0 || outOfStock.every((o) => o.available <= 0),
      names: changed.map((id) => names.get(id)).filter((n): n is string => !!n),
    });
  }

  async function onValid(values: CheckoutInput) {
    if (!navigator.onLine) {
      toast.error(t("offline"));
      return;
    }
    if (!cart || !pricing.current) return;

    const turnstileToken = await turnstile.getToken();
    if (!turnstileToken) {
      form.setError("root", { message: tErrors("BOT_CHECK_FAILED") });
      return;
    }

    const expectedTotalTry = acceptedTotal.current ?? cart.totalTry;
    acceptedTotal.current = null;

    let result: Awaited<ReturnType<typeof createOrderAction>>;
    try {
      result = await createOrderAction({ ...values, turnstileToken, expectedTotalTry });
    } catch {
      // الشبكة أو السيرفر — نفس المفتاح بإعادة المحاولة، فما في طلب مكرر
      toast.error(t("network"), { label: t("summary.retry"), onClick: submit });
      return;
    } finally {
      turnstile.reset();
    }

    if (result.ok) {
      setDone(true);
      saveLastOrderToken(result.data.trackingToken);
      router.replace({
        pathname: "/order/[token]",
        params: { token: result.data.trackingToken },
      });
      clear();
      return;
    }

    switch (result.code) {
      case "PRICE_CHANGED": {
        const details = result.details as { expectedTotalTry: number; totalTry: number };
        setAlert({ kind: "price", oldTotal: details.expectedTotalTry, newTotal: details.totalTry });
        pricing.retry();
        return;
      }
      case "OUT_OF_STOCK":
        showStockAlert((result.details as { outOfStock: OutOfStockLine[] }).outOfStock, []);
        return;
      case "PRODUCT_UNAVAILABLE":
        showStockAlert([], (result.details as { unavailable: number[] }).unavailable);
        return;
    }

    // أخطاء الحقول من السيرفر (نفس المسارات المنقّطة)
    for (const path of Object.keys(result.fieldErrors ?? {})) {
      const name = (path === "acceptKvkk" ? "acceptTerms" : path) as Path;
      form.setError(name, { type: "server" });
    }
    form.setError("root", { message: tErrors(result.code) });
  }

  function submit() {
    void form.handleSubmit(onValid)();
  }

  const fieldError = (name: FieldName) =>
    get(errors, name) || (name === "acceptTerms" && errors.acceptKvkk)
      ? t(`fieldErrors.${messageKey(name)}` as never)
      : undefined;

  const id = (name: string) => `${formId}-${name.replaceAll(".", "-")}`;

  return (
    <>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        aria-labelledby={id("title")}
        className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-8"
      >
        <div className="flex flex-col gap-6">
          <h1
            id={id("title")}
            className="sr-only md:not-sr-only md:text-title md:leading-snug md:font-bold"
          >
            {t("title")}
          </h1>

          {pricing.updated && (
            <Banner
              tone="warning"
              action={
                <Link href="/cart" className="flex min-h-11 items-center px-2 font-bold underline">
                  {t("summary.editCart")}
                </Link>
              }
            >
              {t("summary.updated")}
            </Banner>
          )}

          <Section legend={t("contact.legend")}>
            <Field
              id={id("customer.fullName")}
              label={t("contact.fullName")}
              error={fieldError("customer.fullName")}
            >
              {(aria) => (
                <Input {...aria} autoComplete="name" {...form.register("customer.fullName")} />
              )}
            </Field>
            <Field
              id={id("customer.phone")}
              label={t("contact.phone")}
              hint={t("contact.phoneHint")}
              error={fieldError("customer.phone")}
            >
              {(aria) => (
                <div
                  dir="ltr"
                  className={cn(
                    "flex h-12 overflow-hidden rounded-lg border border-input bg-background focus-within:border-ring focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
                    aria["aria-invalid"] && "border-destructive",
                  )}
                >
                  <span className="flex items-center border-e border-input bg-disabled-field px-3 text-base text-foreground-soft">
                    {t("contact.phonePrefix")}
                  </span>
                  <input
                    {...aria}
                    dir="ltr"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder={t("contact.phonePlaceholder")}
                    className="min-w-0 flex-1 bg-transparent px-3 text-base text-foreground outline-none placeholder:text-faint"
                    {...form.register("customer.phone")}
                  />
                </div>
              )}
            </Field>
          </Section>

          <Section legend={t("address.legend")}>
            {account && !account.signedIn && (
              <p className="text-sm leading-relaxed text-foreground-soft">
                {t.rich("address.haveAccount", {
                  link: (chunks) => (
                    <Link
                      href={{ pathname: "/login", query: { next: "/checkout" } }}
                      className="font-bold text-link underline underline-offset-4"
                    >
                      {chunks}
                    </Link>
                  ),
                })}
              </p>
            )}
            {savedAddresses.length > 0 && (
              <div
                role="radiogroup"
                aria-label={t("address.saved")}
                className="flex flex-col gap-2"
              >
                {savedAddresses.map((a) => {
                  const [line1, line2] = addressLines(a);
                  return (
                    <label key={a.id} className={CHOICE}>
                      <input
                        type="radio"
                        name={id("address-choice")}
                        checked={addressKind === "saved" && addressId === a.id}
                        onChange={() => chooseSaved(a)}
                        className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
                      />
                      <span className="flex min-w-0 flex-col gap-0.5 text-sm leading-relaxed">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold" dir="auto">
                            {a.label || a.fullName}
                          </span>
                          {a.isDefault && (
                            <span className="rounded-sm bg-accent px-2 text-caption font-bold text-primary">
                              {t("address.defaultBadge")}
                            </span>
                          )}
                        </span>
                        <span dir="auto" className="text-foreground-soft">
                          {line1}
                        </span>
                        <span dir="auto" className="text-foreground-soft">
                          {line2}
                        </span>
                      </span>
                    </label>
                  );
                })}
                <label className={CHOICE}>
                  <input
                    type="radio"
                    name={id("address-choice")}
                    checked={addressKind === "new"}
                    onChange={chooseNew}
                    className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
                  />
                  <span className="text-base font-bold">{t("address.newAddress")}</span>
                </label>
                {fieldError("address.addressId") && (
                  <p className="text-caption text-destructive">{fieldError("address.addressId")}</p>
                )}
              </div>
            )}
            {addressKind === "new" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    id={id("address.fields.provinceId")}
                    label={t("address.province")}
                    error={fieldError("address.fields.provinceId")}
                  >
                    {(aria) => (
                      <select
                        {...aria}
                        className={SELECT}
                        {...form.register("address.fields.provinceId", {
                          setValueAs: (v: string) => (v === "" ? undefined : Number(v)),
                          onChange: () =>
                            form.setValue(
                              "address.fields.districtId",
                              undefined as unknown as number,
                            ),
                        })}
                      >
                        <option value="">{t("address.choose")}</option>
                        {options.provinces.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field
                    id={id("address.fields.districtId")}
                    label={t("address.district")}
                    error={fieldError("address.fields.districtId")}
                  >
                    {(aria) => (
                      <select
                        {...aria}
                        disabled={!province}
                        className={SELECT}
                        {...form.register("address.fields.districtId", {
                          setValueAs: (v: string) => (v === "" ? undefined : Number(v)),
                        })}
                      >
                        <option value="">
                          {province ? t("address.choose") : t("address.chooseProvinceFirst")}
                        </option>
                        {province?.districts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                </div>
                <Field
                  id={id("address.fields.neighborhood")}
                  label={t("address.neighborhood")}
                  error={fieldError("address.fields.neighborhood")}
                >
                  {(aria) => (
                    <Input {...aria} dir="auto" {...form.register("address.fields.neighborhood")} />
                  )}
                </Field>
                <Field
                  id={id("address.fields.street")}
                  label={t("address.street")}
                  error={fieldError("address.fields.street")}
                >
                  {(aria) => (
                    <Input
                      {...aria}
                      dir="auto"
                      autoComplete="address-line1"
                      {...form.register("address.fields.street")}
                    />
                  )}
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    id={id("address.fields.buildingNo")}
                    label={t("address.buildingNo")}
                    error={fieldError("address.fields.buildingNo")}
                  >
                    {(aria) => (
                      <Input {...aria} dir="auto" {...form.register("address.fields.buildingNo")} />
                    )}
                  </Field>
                  <Field
                    id={id("address.fields.apartmentNo")}
                    label={t("address.apartmentNo")}
                    error={fieldError("address.fields.apartmentNo")}
                  >
                    {(aria) => (
                      <Input
                        {...aria}
                        dir="auto"
                        {...form.register("address.fields.apartmentNo")}
                      />
                    )}
                  </Field>
                </div>
                {account?.signedIn && account.addresses.length < MAX_ADDRESSES && (
                  <Controller
                    control={form.control}
                    name="address.saveToAccount"
                    render={({ field }) => (
                      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                        <Checkbox
                          ref={field.ref}
                          checked={field.value === true}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                          onBlur={field.onBlur}
                          className="size-[22px]"
                        />
                        {t("address.saveToAccount")}
                      </label>
                    )}
                  />
                )}
              </>
            )}
          </Section>

          <Section legend={t("payment.legend")} gap="gap-2">
            {noMethods ? (
              <Banner tone="warning">{t("payment.none")}</Banner>
            ) : (
              options.paymentMethods.map(({ method, reservationHours }) => (
                <label
                  key={method}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border border-input bg-background p-3 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:checked]:ring-1 has-[:checked]:ring-primary"
                >
                  <input
                    type="radio"
                    value={method}
                    className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary"
                    {...form.register("paymentMethod")}
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-base font-bold">
                      {t(`payment.methods.${method}.label`)}
                    </span>
                    <span className="text-caption leading-relaxed text-foreground-soft">
                      {t(`payment.methods.${method}.description`)}
                      {reservationHours !== null && (
                        <> {t("payment.reservation", { hours: reservationHours })}</>
                      )}
                    </span>
                  </span>
                </label>
              ))
            )}
          </Section>
        </div>

        <aside
          aria-labelledby={id("summary")}
          className="flex flex-col gap-4 lg:sticky lg:top-20 lg:rounded-lg lg:border lg:border-border lg:p-4"
        >
          <Summary
            titleId={id("summary")}
            cart={cart}
            status={pricing.status}
            onRetry={pricing.retry}
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex min-h-11 items-start gap-2.5">
              <Controller
                control={form.control}
                name="acceptTerms"
                render={({ field }) => (
                  <Checkbox
                    ref={field.ref}
                    id={id("acceptTerms")}
                    checked={field.value === true}
                    onCheckedChange={(checked) => {
                      field.onChange(checked === true);
                      form.setValue("acceptKvkk", (checked === true) as true, {
                        shouldValidate: form.formState.isSubmitted,
                      });
                    }}
                    onBlur={field.onBlur}
                    aria-invalid={fieldError("acceptTerms") ? true : undefined}
                    aria-describedby={
                      fieldError("acceptTerms") ? `${id("acceptTerms")}-error` : undefined
                    }
                    className="mt-0.5 size-[22px]"
                  />
                )}
              />
              <label htmlFor={id("acceptTerms")} className="text-sm leading-relaxed">
                <ConsentText />
              </label>
            </div>
            {fieldError("acceptTerms") && (
              <p id={`${id("acceptTerms")}-error`} className="text-caption text-destructive">
                {fieldError("acceptTerms")}
              </p>
            )}
          </div>

          {turnstile.widget}

          <BuyBar className="lg:border-t lg:border-border lg:pt-3">
            {fieldErrors.length > 0 ? (
              <button
                type="button"
                role="alert"
                onClick={focusFirst}
                className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg bg-error px-3 py-2 text-start text-caption text-error-foreground"
              >
                <CircleAlertIcon
                  className="size-[18px] shrink-0"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
                <span className="flex-1">{t("errorSummary", { count: fieldErrors.length })}</span>
                <span className="font-bold underline underline-offset-4">{t("showFirst")}</span>
              </button>
            ) : (
              errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>
            )}
            <Button
              type="submit"
              variant="buy"
              size="lg"
              className="w-full"
              disabled={busy || blocked}
              aria-busy={busy || undefined}
            >
              {busy ? (
                <>
                  <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
                  {t("submitting")}
                </>
              ) : (
                <>
                  {t("submit")}
                  {cart && (
                    <>
                      <span aria-hidden="true">·</span>
                      <Money tryAmount={cart.totalTry} usdCents={cart.totalUsdCents} />
                    </>
                  )}
                </>
              )}
            </Button>
          </BuyBar>
        </aside>
      </form>

      <CheckoutAlert
        alert={alert}
        onConfirmPrice={(total) => {
          acceptedTotal.current = total;
          setAlert(null);
          submit();
        }}
        onCart={() => {
          setAlert(null);
          router.push("/cart");
        }}
      />
    </>
  );
}

function Section({
  legend,
  gap = "gap-3",
  children,
}: {
  legend: string;
  gap?: string;
  children: ReactNode;
}) {
  return (
    <fieldset className={cn("m-0 flex min-w-0 flex-col border-0 p-0", gap)}>
      <legend className="mb-3 p-0 text-lg leading-snug font-bold">{legend}</legend>
      {children}
    </fieldset>
  );
}

type AriaProps = {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/** تسمية فوق، ووصف أو خطأ تحت (13px) مربوطين بـ aria-describedby — DESIGN.md §Input */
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
        <p id={`${id}-error`} className="text-caption text-destructive">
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

function Summary({
  titleId,
  cart,
  status,
  onRetry,
}: {
  titleId: string;
  cart: PricedCart | null;
  status: "idle" | "loading" | "ready" | "error";
  onRetry: () => void;
}) {
  const t = useTranslations("checkout.summary");
  const stale = status === "loading";
  const count = cart?.lines.reduce((s, l) => s + l.quantity, 0) ?? 0;
  const shipping = cart?.shipping;

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 text-sm">
      <h2 id={titleId} className="text-lg leading-snug font-bold">
        {t("title")}
      </h2>
      {status === "error" && (
        <Banner
          tone="error"
          action={
            <Button variant="link" className="min-h-11 px-2 font-bold" onClick={onRetry}>
              {t("retry")}
            </Button>
          }
        >
          {t("priceFailed")}
        </Banner>
      )}
      <div
        aria-busy={stale}
        className={cn(
          "flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 transition-opacity",
          stale && "opacity-60",
        )}
      >
        {cart ? (
          <ul className="flex flex-col gap-1.5 border-b border-border pb-2">
            {cart.lines.map((line) => (
              <li key={line.variantId} className="flex justify-between gap-3">
                <span className="min-w-0 leading-relaxed text-foreground-soft">
                  {line.name}
                  {line.label && <> ({line.label})</>}{" "}
                  <span dir="ltr" className="whitespace-nowrap text-muted-foreground">
                    {t("lineQuantity", { quantity: line.quantity })}
                  </span>
                </span>
                <Money tryAmount={line.lineTotalTry} usdCents={line.lineUsdCents} />
              </li>
            ))}
          </ul>
        ) : (
          <Skeleton className="h-10 w-full" />
        )}
        <dl className="flex flex-col gap-2">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t("items", { count })}</dt>
            <dd>
              {cart ? (
                <Money tryAmount={cart.subtotalTry} usdCents={cart.subtotalUsdCents} />
              ) : (
                <Skeleton className="h-5 w-20" />
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">{t("shipping")}</dt>
            <dd className="text-end">
              {!shipping ? (
                <Skeleton className="h-5 w-16" />
              ) : shipping.unavailable ? (
                <span className="text-destructive">{t("shippingUnavailable")}</span>
              ) : shipping.feeTry === 0 ? (
                <span className="font-bold text-primary">{t("shippingFree")}</span>
              ) : shipping.feeTry !== null ? (
                <Money tryAmount={shipping.feeTry} usdCents={shipping.feeUsdCents ?? 0} />
              ) : (
                <span className="text-muted-foreground">{t("shippingPickProvince")}</span>
              )}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2">
            <dt className="text-base font-bold">{t("total")}</dt>
            <dd>
              {cart ? (
                <span className="flex flex-wrap items-baseline justify-end gap-x-1.5">
                  <CurrencyOnly currency="TRY">
                    <span dir="ltr" className="text-xl font-bold whitespace-nowrap">
                      {formatTry(cart.totalTry)}
                    </span>{" "}
                    <span dir="ltr" className="text-xs whitespace-nowrap text-muted-foreground">
                      ≈ {formatUsdCents(cart.totalUsdCents)}
                    </span>
                  </CurrencyOnly>
                  <CurrencyOnly currency="USD">
                    <span dir="ltr" className="text-xl font-bold whitespace-nowrap">
                      {formatUsdCents(cart.totalUsdCents)}
                    </span>{" "}
                    <span dir="ltr" className="text-xs whitespace-nowrap text-muted-foreground">
                      ≈ {formatTry(cart.totalTry)}
                    </span>
                  </CurrencyOnly>
                </span>
              ) : (
                <Skeleton className="h-7 w-24" />
              )}
            </dd>
          </div>
        </dl>
      </div>
      <span role="status" className="sr-only">
        {stale ? t("updating") : ""}
      </span>
    </section>
  );
}

/** تنبيه بيوقف الإرسال: السعر أو المخزون تغيّر — ما بيتسكّر إلا باختيار (DESIGN.md §Alert dialog) */
function CheckoutAlert({
  alert,
  onConfirmPrice,
  onCart,
}: {
  alert: AlertState | null;
  onConfirmPrice: (total: number) => void;
  onCart: () => void;
}) {
  const t = useTranslations("checkout.alert");
  const amount = (chunks: ReactNode) => (
    <strong dir="ltr" className="whitespace-nowrap">
      {chunks}
    </strong>
  );

  return (
    <AlertDialog open={alert !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <span className="flex size-10 items-center justify-center rounded-full bg-warning text-warning-foreground">
            <TriangleAlertIcon className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <AlertDialogTitle>
            {alert?.kind === "price"
              ? t("price.title")
              : alert?.gone
                ? t("stock.titleGone")
                : t("stock.titleReduced")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {alert?.kind === "price"
              ? t.rich("price.body", {
                  newTotal: formatTry(alert.newTotal),
                  oldTotal: formatTry(alert.oldTotal),
                  amount,
                })
              : alert && alert.names.length > 0
                ? t("stock.body", { names: alert.names.map((n) => `«${n}»`).join("، ") })
                : t("stock.bodyGeneric")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-col gap-2 sm:flex-col">
          {alert?.kind === "price" ? (
            <>
              <AlertDialogAction className="w-full" onClick={() => onConfirmPrice(alert.newTotal)}>
                {t("price.confirm")}
              </AlertDialogAction>
              <AlertDialogCancel className="w-full" onClick={onCart}>
                {t("backToCart")}
              </AlertDialogCancel>
            </>
          ) : (
            <AlertDialogAction className="w-full" onClick={onCart}>
              {t("stock.action")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function CheckoutSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
