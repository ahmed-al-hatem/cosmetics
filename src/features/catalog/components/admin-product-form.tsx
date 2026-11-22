"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldErrors,
  type FieldPath,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ExternalLinkIcon,
  MinusIcon,
  PlusIcon,
} from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatExpiryMonth,
  PRODUCT_MAX_VARIANTS,
  PRODUCT_STATUS_TONE,
} from "@/features/catalog/admin";
import {
  productFormSchema,
  type ProductFormInput,
  type ProductInput,
} from "@/features/catalog/schemas";
import { saveProductAction } from "@/features/catalog/server/admin-actions";
import type {
  AdminProductForm as Product,
  BrandOption,
  CategoryOption,
} from "@/features/catalog/server/admin-products";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry } from "@/utils/format";
import { parseUsdCents, usdCentsToInput, usdCentsToTry } from "@/utils/money";
import { AiAssist, type AiProductContext } from "./admin-product-ai";
import { ArchiveButton } from "./admin-product-controls";
import { ProductPhotos, type Photo } from "./admin-product-photos";

const TEXTAREA =
  "w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5 text-base leading-relaxed text-foreground transition-colors placeholder:text-faint focus-visible:border-ring aria-invalid:border-destructive";

/** نص لاتيني (سعر، رقم) جوا جملة عربية */
const isolate = (s: string) => `⁦${s}⁩`;

type Section = "desc" | "stock" | "ship";

const SECTION_FIELDS: Record<Section, (keyof ProductFormInput)[]> = {
  desc: ["description", "usage", "ingredients", "warnings"],
  stock: ["lowStockThreshold", "expiry"],
  ship: ["desi"],
};

/** عدد الحقول اللي فيها خطأ (للملخص فوق أزرار الحفظ) */
function countErrors(errors: unknown): number {
  if (!errors || typeof errors !== "object") return 0;
  const e = errors as Record<string, unknown>;
  if (typeof e.message === "string") return 1;
  return Object.entries(e)
    .filter(([k]) => k !== "ref" && k !== "root")
    .reduce((n, [, v]) => n + countErrors(v), 0);
}

const emptyVariant = { label: "", price: "", compareAt: "", stock: "0" };

function defaultValues(product: Product | null): ProductFormInput {
  const variants = product?.variants.length
    ? product.variants.map((v) => ({
        id: v.id,
        label: v.label,
        price: usdCentsToInput(v.priceUsdCents),
        compareAt: v.compareAtPriceUsdCents ? usdCentsToInput(v.compareAtPriceUsdCents) : "",
        stock: String(v.stockOnHand),
        stockBefore: v.stockOnHand,
      }))
    : [emptyVariant];
  const threshold = product?.variants[0]?.lowStockThreshold;
  return {
    id: product?.id,
    intent: "draft",
    name: product?.name ?? "",
    categoryId: product?.categoryId ?? null,
    brandId: product?.brandId ?? null,
    hasVariants: product ? product.hasVariants && variants.length > 1 : false,
    variants,
    description: product?.description ?? "",
    usage: product?.usage ?? "",
    ingredients: product?.ingredients ?? "",
    warnings: product?.warnings ?? "",
    lowStockThreshold: threshold === null || threshold === undefined ? "" : String(threshold),
    expiry: "",
    desi: product?.desi ?? "",
    isFeatured: product?.isFeatured ?? false,
    images:
      product?.images.map(({ storageKey, width, height }) => ({ storageKey, width, height })) ?? [],
  };
}

/**
 * فورم المنتج (canvas `M-Add` / `M-AddFilled` / `M-AddErrors`) — إضافة وتعديل، مريح من الهاتف:
 * الصور من الكاميرا أو المعرض (بتتصغّر وبترتفع فوراً)، الأساسيات، حجم واحد أو أحجام بسعر ومخزون،
 * وأقسام اختيارية. «حفظ كمسودة» أو «نشر»؛ النشر بيطلب صورة. الأخطاء جنب الحقول + ملخص فوق الأزرار.
 */
export function AdminProductForm({
  product,
  categories,
  brands,
  rate,
  defaults,
  ai,
}: {
  product: Product | null;
  categories: CategoryOption[];
  brands: BrandOption[];
  rate: string;
  defaults: { lowStockThreshold: number; desi: number };
  /** مساعد الكتابة: مفعّل ومضبوط (لوحة المساعد أو `AI_*`)، وكلمات التنبيه الإضافية */
  ai: { enabled: boolean; blockedTerms: string[] };
}) {
  const t = useTranslations("admin.product");
  const tList = useTranslations("admin.products");
  const tShell = useTranslations("admin.shell");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const form = useForm<ProductFormInput, unknown, ProductInput>({
    resolver: zodResolver(productFormSchema),
    defaultValues: defaultValues(product),
  });
  const { register, control, setValue, formState } = form;
  const variants = useFieldArray({ control, name: "variants", keyName: "fieldKey" });

  const [photos, setPhotos] = useState<Photo[]>(
    () =>
      product?.images.map((img) => ({
        key: img.storageKey,
        previewUrl: img.url,
        image: { storageKey: img.storageKey, width: img.width, height: img.height },
      })) ?? [],
  );
  const [photosTouched, setPhotosTouched] = useState(false);
  const [rootId, setRootId] = useState<number | null>(() => {
    const id = product?.categoryId;
    if (id === undefined) return null;
    return categories.find((c) => c.id === id || c.children.some((s) => s.id === id))?.id ?? null;
  });
  const [open, setOpen] = useState<Section | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const leaving = useRef(false);

  const uploading = photos.some((p) => !p.image);
  const dirty = formState.isDirty || photosTouched;

  // الصور المرفوعة ← قيمة الفورم (الأولى = الرئيسية)
  useEffect(() => {
    const done = photos.flatMap((p) => (p.image ? [p.image] : []));
    setValue("images", done, { shouldDirty: photosTouched });
    if (done.length) form.clearErrors("images");
  }, [photos, photosTouched, setValue, form]);

  // تغييرات مش محفوظة ← المتصفح بيسأل قبل إغلاق الصفحة
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!leaving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const [description, usage, ingredients] = useWatch({
    control,
    name: ["description", "usage", "ingredients"],
  });
  const aiContext = (): AiProductContext => {
    const v = form.getValues();
    return { name: v.name, categoryId: v.categoryId, brandId: v.brandId };
  };
  const applyAi = (key: "description" | "usage" | "ingredients") => (text: string) =>
    setValue(key, text, { shouldDirty: true, shouldValidate: true });

  const [name, categoryId, hasVariants, watched, isFeatured, brandId] = useWatch({
    control,
    name: ["name", "categoryId", "hasVariants", "variants", "isFeatured", "brandId"],
  });

  const pricesOk = watched.every(
    (v) => (parseUsdCents(v.price) ?? 0) > 0 && (!hasVariants || v.label.trim() !== ""),
  );
  const readyN =
    (photos.some((p) => p.image) ? 1 : 0) +
    (name.trim().length >= 3 ? 1 : 0) +
    (categoryId !== null ? 1 : 0) +
    (pricesOk ? 1 : 0);

  const errorCount = formState.isSubmitted ? countErrors(formState.errors) : 0;
  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;
  const errorOf = (path: FieldPath<ProductFormInput>) => {
    const parts = path.split(".");
    let e: unknown = formState.errors;
    for (const p of parts) e = (e as Record<string, unknown> | undefined)?.[p];
    return msg((e as { message?: string } | undefined)?.message);
  };

  function pickRoot(root: CategoryOption) {
    setRootId(root.id);
    setValue("categoryId", root.children.length ? null : root.id, { shouldDirty: true });
    if (!root.children.length) form.clearErrors("categoryId");
  }
  function pickSub(id: number) {
    setValue("categoryId", id, { shouldDirty: true });
    form.clearErrors("categoryId");
  }

  function toggleVariants(on: boolean) {
    setValue("hasVariants", on, { shouldDirty: true });
    if (on && variants.fields.length < 2) variants.append(emptyVariant);
    if (!on && variants.fields.length > 1) {
      variants.remove(Array.from({ length: variants.fields.length - 1 }, (_, i) => i + 1));
    }
  }

  function onInvalid(errors: FieldErrors<ProductFormInput>) {
    // شرط الصور بالـ superRefine تبع الـ schema، و Zod ما بيشغّله إذا في حقل تاني غلط —
    // فمنضيفه هون حتى الملخص يعدّ كل الناقص من أول ضغطة
    if (
      !errors.images &&
      form.getValues("intent") === "publish" &&
      form.getValues("images").length === 0
    ) {
      form.setError("images", { message: "invalid_images_required" });
      errors = { ...errors, images: { type: "custom", message: "invalid_images_required" } };
    }
    const section = (Object.keys(SECTION_FIELDS) as Section[]).find((s) =>
      SECTION_FIELDS[s].some((f) => f in errors),
    );
    const first = errors.images
      ? "p-photos"
      : errors.name
        ? "p-name"
        : errors.categoryId
          ? "p-cat"
          : errors.variants
            ? "p-variants"
            : section
              ? `p-sec-${section}`
              : null;
    if (section) setOpen(section);
    if (first) {
      requestAnimationFrame(() =>
        document.getElementById(first)?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
    }
  }

  async function onValid() {
    setSaving(true);
    try {
      // الـ action بيعيد التحقق من القيم كما هي (z.input)، مش من الناتج المحوّل
      const result = await saveProductAction(form.getValues());
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          form.setError(path as FieldPath<ProductFormInput>, { message });
        }
        const details = result.details as { index?: number } | undefined;
        const message = tErrors(result.code as never);
        if (result.code === "CATEGORY_INVALID") form.setError("categoryId", { message });
        if (result.code === "EXPIRY_NEEDS_STOCK") {
          form.setError("expiry", { message });
          setOpen("stock");
        }
        if (result.code === "PRODUCT_IMAGE_INVALID") form.setError("images", { message });
        if (
          (result.code === "STOCK_CHANGED" || result.code === "STOCK_BELOW_RESERVED") &&
          details?.index !== undefined
        ) {
          form.setError(`variants.${details.index}.stock`, { message });
        }
        if (result.code !== "INVALID_INPUT") toast.error(message);
        onInvalid(form.formState.errors);
        return;
      }
      leaving.current = true;
      toast.show(t(`saved.${result.data.status}`));
      router.push("/admin/products");
      router.refresh();
    } catch {
      toast.error(tErrors("UNKNOWN"));
    } finally {
      setSaving(false);
    }
  }

  function submit(intent: "draft" | "publish") {
    setValue("intent", intent);
    void form.handleSubmit(onValid, onInvalid)();
  }

  function back() {
    if (dirty) setDiscardOpen(true);
    else router.push("/admin/products");
  }

  const isActive = product?.status === "active";
  const root = categories.find((c) => c.id === rootId);

  /* ── معاينة السعر بالليرة (حجم واحد) ── */
  const priceCents = parseUsdCents(watched[0]?.price ?? "");
  const oldCents = parseUsdCents(watched[0]?.compareAt ?? "");
  const rateLabel = isolate(rate.replace(/\.?0+$/, ""));
  let preview = t("basics.previewEmpty");
  if (priceCents && priceCents > 0) {
    const price = isolate(formatTry(usdCentsToTry(priceCents, rate)));
    preview =
      oldCents && oldCents > priceCents
        ? t("basics.previewDiscount", {
            price,
            old: isolate(formatTry(usdCentsToTry(oldCents, rate))),
            percent: isolate(`${Math.round((1 - priceCents / oldCents) * 100)}%`),
            rate: rateLabel,
          })
        : t("basics.preview", { price, rate: rateLabel });
  }

  return (
    <>
      {/* الشريط الأخضر (موبايل) / العنوان (سطح المكتب) — نفس AdminPageHeader، بس الرجوع بيسأل قبل ما يضيع شي */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-1 bg-primary px-2 text-primary-foreground md:static md:h-auto md:bg-transparent md:px-6 md:pt-6 md:text-foreground">
        <button
          type="button"
          onClick={back}
          aria-label={tShell("back")}
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white/10 md:-ms-2 md:hover:bg-muted"
        >
          <ChevronLeftIcon
            className="size-[22px] rtl:-scale-x-100"
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>
        <h1 className="min-w-0 truncate text-lg leading-snug font-bold md:text-2xl">
          {product ? t("editTitle") : t("newTitle")}
        </h1>
        {product && (
          <div className="ms-auto flex shrink-0 items-center gap-2 pe-2 md:pe-0">
            {isActive && product.slug && (
              <Link
                href={{ pathname: "/products/[slug]", params: { slug: product.slug } }}
                target="_blank"
                className="flex h-11 items-center gap-1 text-sm font-bold underline-offset-4 hover:underline max-md:sr-only"
              >
                {t("viewInStore")}
                <ExternalLinkIcon className="size-4" aria-hidden="true" />
              </Link>
            )}
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
                PRODUCT_STATUS_TONE[product.status],
              )}
            >
              {tList(`status.${product.status}`)}
            </span>
          </div>
        )}
      </header>

      <main className="flex flex-col md:px-6 md:pb-6">
        {/* اكتمال الحقول الأساسية */}
        <div className="sticky top-14 z-20 flex flex-col gap-1.5 border-b border-border bg-background px-3 py-2.5 md:static md:mt-4 md:max-w-3xl md:rounded-t-xl md:border md:border-b-0">
          <div className="flex justify-between gap-2 text-[13px]">
            <span className="font-bold">
              {readyN === 4 ? t("readyAll") : t("ready", { count: readyN })}
            </span>
            <span className="text-muted-foreground">{t("readyHint")}</span>
          </div>
          <div
            role="progressbar"
            aria-label={t("readyLabel")}
            aria-valuemin={0}
            aria-valuemax={4}
            aria-valuenow={readyN}
            className="h-1.5 overflow-hidden rounded-full bg-admin-canvas"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${(readyN / 4) * 100}%` }}
            />
          </div>
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit("publish");
          }}
          className="flex flex-col md:max-w-3xl"
        >
          <div className="flex flex-col gap-3 p-3 md:px-0">
            <ProductPhotos
              productId={product?.id ?? null}
              photos={photos}
              onChange={(update) => {
                setPhotosTouched(true);
                setPhotos(update);
              }}
              error={errorOf("images")}
            />

            {/* ── الأساسيات ── */}
            <section className="flex flex-col gap-3.5 rounded-xl border border-border bg-card p-3.5">
              <h2 className="text-[17px] font-bold">{t("basics.title")}</h2>

              <Field id="p-name" label={t("basics.name")} error={errorOf("name")}>
                <Input
                  id="p-name"
                  dir="auto"
                  placeholder={t("basics.namePlaceholder")}
                  aria-invalid={!!errorOf("name") || undefined}
                  {...register("name")}
                />
              </Field>

              <div
                id="p-cat"
                role="group"
                aria-labelledby="p-cat-label"
                className="flex flex-col gap-1.5"
              >
                <span id="p-cat-label" className="text-sm font-bold">
                  {t("basics.category")}
                </span>
                {categories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("basics.noCategories")}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {categories.map((c) => (
                      <Chip key={c.id} on={rootId === c.id} onClick={() => pickRoot(c)}>
                        {c.name}
                        {!c.isActive && ` (${t("basics.hidden")})`}
                      </Chip>
                    ))}
                  </div>
                )}
                {root && root.children.length > 0 && (
                  <div
                    role="group"
                    aria-label={t("basics.subcategory")}
                    className="flex animate-rise flex-wrap gap-2 rounded-xl bg-muted/60 p-2.5"
                  >
                    {root.children.map((s) => (
                      <Chip key={s.id} on={categoryId === s.id} onClick={() => pickSub(s.id)}>
                        {s.name}
                        {!s.isActive && ` (${t("basics.hidden")})`}
                      </Chip>
                    ))}
                  </div>
                )}
                <FieldError message={errorOf("categoryId")} />
              </div>

              {brands.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span id="p-brand" className="text-sm font-bold">
                    {t("basics.brand")}{" "}
                    <span className="font-normal text-muted-foreground">
                      {t("basics.optional")}
                    </span>
                  </span>
                  <Select
                    value={brandId === null ? "none" : String(brandId)}
                    onValueChange={(v) =>
                      setValue("brandId", v === "none" ? null : Number(v), { shouldDirty: true })
                    }
                  >
                    <SelectTrigger
                      aria-labelledby="p-brand"
                      className="w-full data-[size=default]:h-12"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("basics.noBrand")}</SelectItem>
                      {brands.map((b) => (
                        <SelectItem key={b.id} value={String(b.id)}>
                          <span dir="ltr">{b.name}</span>
                          {b.nameAr && ` — ${b.nameAr}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2.5">
                <span className="flex flex-col">
                  <span className="text-sm font-bold">{t("basics.multi")}</span>
                  <span className="text-[13px] text-muted-foreground">{t("basics.multiHint")}</span>
                </span>
                <Checkbox
                  checked={hasVariants}
                  onCheckedChange={(v) => toggleVariants(v === true)}
                  className="size-[22px]"
                />
              </label>

              <div id="p-variants" className="flex flex-col gap-3">
                {!hasVariants ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Field
                        id="p-usd"
                        label={t("basics.price")}
                        error={errorOf("variants.0.price")}
                      >
                        <UsdInput
                          id="p-usd"
                          invalid={!!errorOf("variants.0.price")}
                          {...register("variants.0.price")}
                        />
                      </Field>
                      <Field
                        id="p-old"
                        label={
                          <>
                            {t("basics.compareAt")}{" "}
                            <span className="font-normal text-muted-foreground">
                              {t("basics.optional")}
                            </span>
                          </>
                        }
                        error={errorOf("variants.0.compareAt")}
                      >
                        <UsdInput
                          id="p-old"
                          invalid={!!errorOf("variants.0.compareAt")}
                          {...register("variants.0.compareAt")}
                        />
                      </Field>
                    </div>
                    <p
                      aria-live="polite"
                      className="rounded-xl bg-accent px-3 py-2.5 text-sm leading-relaxed"
                    >
                      {preview}
                    </p>
                    <StockField
                      index={0}
                      label={t("basics.qty")}
                      form={form}
                      reserved={
                        product?.variants.find((v) => v.id === watched[0]?.id)?.stockReserved ?? 0
                      }
                      error={errorOf("variants.0.stock")}
                    />
                  </>
                ) : (
                  <>
                    {variants.fields.map((field, i) => {
                      const reserved =
                        product?.variants.find((v) => v.id === watched[i]?.id)?.stockReserved ?? 0;
                      return (
                        <div
                          key={field.fieldKey}
                          className="flex flex-col gap-2 rounded-xl border border-border bg-muted/40 p-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold">
                              {t("basics.sizeTitle", { n: i + 1 })}
                            </span>
                            {variants.fields.length > 2 && (
                              <button
                                type="button"
                                onClick={() => variants.remove(i)}
                                className="min-h-11 cursor-pointer px-1 text-sm font-bold text-destructive underline"
                              >
                                {t("basics.removeSize")}
                              </button>
                            )}
                          </div>
                          <Input
                            dir="auto"
                            aria-label={t("basics.sizeLabel", { n: i + 1 })}
                            placeholder={t("basics.sizeLabelPlaceholder")}
                            aria-invalid={!!errorOf(`variants.${i}.label`) || undefined}
                            {...register(`variants.${i}.label`)}
                          />
                          <FieldError message={errorOf(`variants.${i}.label`)} />
                          <div className="grid grid-cols-2 gap-2">
                            <UsdInput
                              aria-label={t("basics.sizePrice", { n: i + 1 })}
                              invalid={!!errorOf(`variants.${i}.price`)}
                              {...register(`variants.${i}.price`)}
                            />
                            <UsdInput
                              aria-label={t("basics.sizeCompare", { n: i + 1 })}
                              invalid={!!errorOf(`variants.${i}.compareAt`)}
                              placeholder={t("basics.compareAt")}
                              {...register(`variants.${i}.compareAt`)}
                            />
                          </div>
                          <FieldError
                            message={
                              errorOf(`variants.${i}.price`) ?? errorOf(`variants.${i}.compareAt`)
                            }
                          />
                          <StockField
                            index={i}
                            label={t("basics.sizeQty", { n: i + 1 })}
                            form={form}
                            reserved={reserved}
                            error={errorOf(`variants.${i}.stock`)}
                          />
                        </div>
                      );
                    })}
                    {variants.fields.length < PRODUCT_MAX_VARIANTS && (
                      <Button
                        type="button"
                        variant="outline"
                        size="default"
                        onClick={() => variants.append(emptyVariant)}
                      >
                        {t("basics.addSize")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* ── أقسام اختيارية ── */}
            <section className="flex flex-col rounded-xl border border-border bg-card px-3.5 py-1">
              <Accordion
                id="desc"
                title={t("extras.desc")}
                hint={t("extras.optional")}
                open={open === "desc"}
                onToggle={() => setOpen(open === "desc" ? null : "desc")}
              >
                <TextArea
                  id="p-desc"
                  label={t("extras.descLabel")}
                  placeholder={t("extras.descPlaceholder")}
                  rows={3}
                  error={errorOf("description")}
                  {...register("description")}
                />
                <AiAssist
                  field="description"
                  value={description ?? ""}
                  context={aiContext}
                  enabled={ai.enabled}
                  blockedTerms={ai.blockedTerms}
                  onApply={applyAi("description")}
                />
                <TextArea
                  id="p-usage"
                  label={t("extras.usage")}
                  rows={2}
                  error={errorOf("usage")}
                  {...register("usage")}
                />
                <AiAssist
                  field="usage"
                  value={usage ?? ""}
                  context={aiContext}
                  enabled={ai.enabled}
                  blockedTerms={ai.blockedTerms}
                  onApply={applyAi("usage")}
                />
                <TextArea
                  id="p-ingredients"
                  label={t("extras.ingredients")}
                  placeholder={t("extras.ingredientsPlaceholder")}
                  rows={2}
                  dir="auto"
                  error={errorOf("ingredients")}
                  {...register("ingredients")}
                />
                <AiAssist
                  field="ingredients"
                  value={ingredients ?? ""}
                  context={aiContext}
                  enabled={ai.enabled}
                  blockedTerms={ai.blockedTerms}
                  onApply={applyAi("ingredients")}
                />
                <TextArea
                  id="p-warnings"
                  label={t("extras.warnings")}
                  rows={2}
                  error={errorOf("warnings")}
                  {...register("warnings")}
                />
              </Accordion>
              <Accordion
                id="stock"
                title={t("extras.stock")}
                hint={t("extras.optional")}
                open={open === "stock"}
                onToggle={() => setOpen(open === "stock" ? null : "stock")}
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field id="p-low" label={t("extras.low")} error={errorOf("lowStockThreshold")}>
                    <Input
                      id="p-low"
                      dir="ltr"
                      inputMode="numeric"
                      placeholder={t("extras.lowPlaceholder", { n: defaults.lowStockThreshold })}
                      aria-invalid={!!errorOf("lowStockThreshold") || undefined}
                      {...register("lowStockThreshold")}
                    />
                  </Field>
                  <Field id="p-exp" label={t("extras.expiry")} error={errorOf("expiry")}>
                    <Input
                      id="p-exp"
                      dir="ltr"
                      inputMode="numeric"
                      placeholder="MM/YYYY"
                      aria-invalid={!!errorOf("expiry") || undefined}
                      aria-describedby="p-exp-hint"
                      {...register("expiry")}
                    />
                  </Field>
                </div>
                <p id="p-exp-hint" className="text-[13px] text-muted-foreground">
                  {t("extras.expiryHint")}
                  {product?.nearestExpiry && (
                    <>
                      {" "}
                      {t("extras.nearestExpiry", {
                        date: isolate(formatExpiryMonth(product.nearestExpiry)),
                      })}
                    </>
                  )}
                </p>
              </Accordion>
              <Accordion
                id="ship"
                title={t("extras.ship")}
                hint={t("extras.optional")}
                open={open === "ship"}
                onToggle={() => setOpen(open === "ship" ? null : "ship")}
              >
                <Field id="p-desi" label={t("extras.desi")} error={errorOf("desi")}>
                  <Input
                    id="p-desi"
                    dir="ltr"
                    inputMode="decimal"
                    placeholder={String(defaults.desi)}
                    aria-invalid={!!errorOf("desi") || undefined}
                    aria-describedby="p-desi-hint"
                    {...register("desi")}
                  />
                </Field>
                <p id="p-desi-hint" className="text-[13px] text-muted-foreground">
                  {t("extras.desiHint", { n: isolate(String(defaults.desi)) })}
                </p>
              </Accordion>
              <label className="flex min-h-13 cursor-pointer items-center justify-between gap-2.5 py-1">
                <span className="text-[15px] font-bold">{t("featured")}</span>
                <Checkbox
                  checked={isFeatured}
                  onCheckedChange={(v) => setValue("isFeatured", v === true, { shouldDirty: true })}
                  className="size-[22px]"
                />
              </label>
            </section>
          </div>

          {/* الأرشفة من صفحة المنتج — على الموبايل ما في زر أرشفة بالكروت */}
          {product && (
            <div className="flex justify-center px-3 pb-3 md:justify-start md:px-0">
              <ArchiveButton
                productId={product.id}
                name={product.name}
                archived={product.status === "archived"}
              />
            </div>
          )}

          {/* ── الحفظ (ثابت تحت) ── */}
          <div className="sticky bottom-0 z-20 flex flex-col gap-2 border-t border-border bg-background px-3 pt-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(24,27,31,.06)] md:rounded-b-xl md:border md:px-3.5">
            {errorCount > 0 && (
              <div
                role="alert"
                className="rounded-xl bg-error px-3 py-2 text-[13px] text-error-foreground"
              >
                {t("errorsSummary", { count: errorCount })}
              </div>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                disabled={saving || uploading}
                onClick={() => submit("draft")}
              >
                {isActive ? t("hide") : t("saveDraft")}
              </Button>
              <Button
                type="submit"
                size="lg"
                className="flex-[1.4]"
                disabled={saving || uploading}
                aria-busy={saving || undefined}
              >
                {uploading ? t("waitUploads") : product ? t("saveAndPublish") : t("publish")}
              </Button>
            </div>
          </div>
        </form>
      </main>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discard.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discard.body")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("discard.cancel")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              size="default"
              onClick={() => {
                leaving.current = true;
                router.push("/admin/products");
              }}
            >
              {t("discard.confirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/* ───────────────────────── قطع صغيرة ───────────────────────── */

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-[13px] text-error-foreground">
      {message}
    </p>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      {children}
      <FieldError message={error} />
    </div>
  );
}

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-11 cursor-pointer rounded-full border px-3.5 text-sm transition-colors",
        on ? "border-primary bg-accent font-bold" : "border-input bg-background hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/** خانة سعر بالدولار: `$` ثابتة قبل الرقم (اتجاه LTR) */
function UsdInput({
  invalid,
  className,
  ...props
}: React.ComponentProps<"input"> & { invalid?: boolean }) {
  return (
    <div
      dir="ltr"
      className={cn(
        "flex h-12 overflow-hidden rounded-lg border bg-background focus-within:border-ring",
        invalid ? "border-destructive" : "border-input",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="flex items-center border-e border-input bg-muted px-3 text-base"
      >
        $
      </span>
      <input
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        aria-invalid={invalid || undefined}
        className="min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-faint"
        {...props}
      />
    </div>
  );
}

function TextArea({
  id,
  label,
  error,
  ...props
}: React.ComponentProps<"textarea"> & { id: string; label: string; error?: string }) {
  return (
    <Field id={id} label={label} error={error}>
      <textarea
        id={id}
        dir="auto"
        className={TEXTAREA}
        aria-invalid={!!error || undefined}
        {...props}
      />
    </Field>
  );
}

function Accordion({
  id,
  title,
  hint,
  open,
  onToggle,
  children,
}: {
  id: Section;
  title: string;
  hint: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div id={`p-sec-${id}`} className="border-b border-admin-canvas">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`p-sec-${id}-body`}
          onClick={onToggle}
          className="flex min-h-13 w-full cursor-pointer items-center justify-between gap-2 text-start text-[15px] font-bold"
        >
          <span>
            {title} <span className="text-[13px] font-normal text-muted-foreground">{hint}</span>
          </span>
          <ChevronDownIcon
            className={cn(
              "size-5 shrink-0 transition-transform duration-200",
              open && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      </h3>
      {/* مخفي مش محذوف: الحقول مسجّلة بالفورم حتى وهي مسكّرة */}
      <div id={`p-sec-${id}-body`} hidden={!open} className="flex flex-col gap-3 pb-3.5">
        {children}
      </div>
    </div>
  );
}

/** الكمية بالمخزن: − / رقم / + (canvas)، مع المحجوز إذا في */
function StockField({
  index,
  label,
  form,
  reserved,
  error,
}: {
  index: number;
  label: string;
  form: ReturnType<typeof useForm<ProductFormInput, unknown, ProductInput>>;
  reserved: number;
  error?: string;
}) {
  const t = useTranslations("admin.product.basics");
  const path = `variants.${index}.stock` as const;
  const value = useWatch({ control: form.control, name: path });
  const id = `p-qty-${index}`;
  const step = (d: number) => {
    const n = Math.max(0, (Number.parseInt(value, 10) || 0) + d);
    form.setValue(path, String(n), { shouldDirty: true });
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-bold">
          {label}
        </label>
        <div
          className={cn(
            "flex h-12 w-[168px] items-center rounded-full border bg-background px-0.5",
            error ? "border-destructive" : "border-input",
          )}
        >
          <button
            type="button"
            aria-label={t("dec")}
            onClick={() => step(-1)}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-muted"
          >
            <MinusIcon className="size-5" aria-hidden="true" />
          </button>
          <input
            id={id}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            aria-invalid={!!error || undefined}
            className="h-11 min-w-0 flex-1 bg-transparent text-center text-base font-bold outline-none"
            {...form.register(path)}
          />
          <button
            type="button"
            aria-label={t("inc")}
            onClick={() => step(1)}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-muted"
          >
            <PlusIcon className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {reserved > 0 && (
        <p className="text-[13px] text-muted-foreground">{t("reserved", { count: reserved })}</p>
      )}
      <FieldError message={error} />
    </div>
  );
}
