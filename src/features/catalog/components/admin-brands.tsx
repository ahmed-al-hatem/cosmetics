"use client";

import { useState } from "react";
import { StoreImage } from "@/components/store-image";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, SearchIcon, TagIcon } from "lucide-react";
import { ImageUploadField } from "@/components/admin/image-upload-field";
import { EmptyState } from "@/components/states/empty-state";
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
import { brandFormSchema, type BrandFormInput, type BrandInput } from "@/features/catalog/schemas";
import type { AdminBrand } from "@/features/catalog/server/structure";
import {
  deleteBrandAction,
  saveBrandAction,
  uploadBrandLogoAction,
} from "@/features/catalog/server/structure-actions";
import { useRouter } from "@/i18n/navigation";
import { normalizeArabic, slugifyArabic } from "@/utils/arabic";
import { useAdminRun } from "./admin-product-controls";
import { AdminField } from "@/components/admin/admin-field";

/** اسم لاتيني جوا جملة عربية (« » والـ ؟ ما بيتلخبطوا) */
const isolate = (s: string) => `⁨${s}⁩`;

type Editing = { kind: "new" } | { kind: "edit"; brand: AdminBrand };

/**
 * الماركات: قائمة أبجدية بفلتر بالمتصفح (العدد صغير — ما في صفحات)، إضافة وتعديل بنافذة، حذف
 * بتأكيد لماركة ما عليها منتجات بس.
 */
export function AdminBrands({ brands }: { brands: AdminBrand[] }) {
  const t = useTranslations("admin.brands");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [q, setQ] = useState("");
  const needle = normalizeArabic(q);
  const shown = needle
    ? brands.filter((b) => normalizeArabic(`${b.name} ${b.nameAr ?? ""}`).includes(needle))
    : brands;

  return (
    <div className="flex flex-col gap-3 px-3 py-3 md:max-w-3xl md:gap-4 md:px-6 md:py-4">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <label htmlFor="admin-brands-q" className="text-[13px] font-bold max-md:sr-only">
            {t("filter.label")}
          </label>
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <Input
              id="admin-brands-q"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("filter.placeholder")}
              className="h-11 ps-11 max-md:rounded-full"
            />
          </div>
        </div>
        <Button
          type="button"
          size="default"
          className="shrink-0"
          onClick={() => setEditing({ kind: "new" })}
        >
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("new")}
        </Button>
      </div>

      {shown.length === 0 ? (
        <section className="rounded-xl border border-border bg-card">
          {brands.length === 0 ? (
            <EmptyState icon={TagIcon} title={t("empty.title")} description={t("empty.body")} />
          ) : (
            <EmptyState
              icon={SearchIcon}
              title={t("empty.noMatch")}
              action={
                <Button type="button" variant="neutral" size="default" onClick={() => setQ("")}>
                  {t("empty.clear")}
                </Button>
              }
            />
          )}
        </section>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
          {shown.map((brand) => (
            <li key={brand.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3">
              <span className="relative size-11 shrink-0 overflow-hidden rounded-lg border border-border bg-background">
                {brand.logoUrl ? (
                  <StoreImage
                    src={brand.logoUrl}
                    alt=""
                    fill
                    sizes="44px"
                    className="object-contain p-1"
                  />
                ) : (
                  <TagIcon
                    className="absolute inset-0 m-auto size-5 text-faint"
                    aria-label={t("noLogo")}
                  />
                )}
              </span>
              <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span dir="ltr" className="text-[15px] font-bold">
                    {brand.name}
                  </span>
                  {brand.nameAr && (
                    <span className="text-sm text-foreground-soft">{brand.nameAr}</span>
                  )}
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {t("products", { count: brand.productCount })}
                  {" · "}
                  <bdi dir="ltr">{brand.slug}</bdi>
                </span>
              </div>
              <div className="-ms-1 flex items-center gap-x-4">
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-11 px-1 font-bold"
                  onClick={() => setEditing({ kind: "edit", brand })}
                >
                  {t("edit")}
                </Button>
                {brand.totalCount === 0 && <DeleteBrand brand={brand} />}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <BrandDialog
          key={editing.kind === "edit" ? editing.brand.id : "new"}
          brand={editing.kind === "edit" ? editing.brand : null}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function DeleteBrand({ brand }: { brand: AdminBrand }) {
  const t = useTranslations("admin.brands");
  const { pending, run } = useAdminRun();
  const [open, setOpen] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-11 px-1 font-bold text-destructive hover:text-error-foreground"
        onClick={() => setOpen(true)}
      >
        {t("delete")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("deleteDialog.title", { name: isolate(brand.name) })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("deleteDialog.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("deleteDialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() =>
              run(
                () => deleteBrandAction({ brandId: brand.id }),
                t("deleted"),
                () => setOpen(false),
              )
            }
          >
            {t("deleteDialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function BrandDialog({ brand, onClose }: { brand: AdminBrand | null; onClose: () => void }) {
  const t = useTranslations("admin.brands");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const { register, handleSubmit, getValues, setError, setValue, formState, control } = useForm<
    BrandFormInput,
    unknown,
    BrandInput
  >({
    resolver: zodResolver(brandFormSchema),
    defaultValues: {
      id: brand?.id,
      name: brand?.name ?? "",
      nameAr: brand?.nameAr ?? "",
      slug: brand?.slug ?? "",
      logoKey: brand?.logoKey ?? "",
    },
  });
  const [name, slug, logoKey] = useWatch({ control, name: ["name", "slug", "logoKey"] });
  const [uploading, setUploading] = useState(false);
  const slugChanged = brand !== null && slugifyArabic(slug || name) !== brand.slug;

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  // الـ action بيتحقق من القيم الخام (z.input) — مش ناتج الـ schema (فيه null بدل "")
  async function onSubmit() {
    try {
      const result = await saveBrandAction(getValues());
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [path, message] of Object.entries(result.fieldErrors)) {
            setError(path as FieldPath<BrandFormInput>, { message });
          }
          return;
        }
        setError(result.code === "BRAND_SLUG_TAKEN" ? "slug" : "root", {
          message: tErrors(result.code as never),
        });
        return;
      }
      toast.show(brand ? t("saved") : t("created"));
      onClose();
      router.refresh();
    } catch {
      setError("root", { message: tErrors("UNKNOWN") });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("form.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pe-10">
            {brand ? t("form.editTitle", { name: isolate(brand.name) }) : t("form.newTitle")}
          </DialogTitle>
          <DialogDescription>{t("form.description")}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <AdminField
            id="b-name"
            label={t("form.name")}
            hint={t("form.nameHint")}
            error={msg(formState.errors.name?.message)}
          >
            <Input
              id="b-name"
              dir="ltr"
              autoComplete="off"
              placeholder="La Roche-Posay"
              aria-invalid={!!formState.errors.name || undefined}
              className="h-12"
              {...register("name")}
            />
          </AdminField>

          <AdminField
            id="b-name-ar"
            label={t("form.nameAr")}
            hint={t("form.nameArHint")}
            error={msg(formState.errors.nameAr?.message)}
          >
            <Input
              id="b-name-ar"
              autoComplete="off"
              aria-invalid={!!formState.errors.nameAr || undefined}
              className="h-12"
              {...register("nameAr")}
            />
          </AdminField>

          <AdminField
            id="b-slug"
            label={t("form.slug")}
            hint={slugChanged ? t("form.slugChanged") : t("form.slugHint")}
            hintTone={slugChanged ? "warning" : undefined}
            error={msg(formState.errors.slug?.message)}
          >
            <Input
              id="b-slug"
              dir="ltr"
              autoComplete="off"
              placeholder={slugifyArabic(name ?? "")}
              aria-invalid={!!formState.errors.slug || undefined}
              className="h-12"
              {...register("slug")}
            />
          </AdminField>

          <ImageUploadField
            id="b-logo"
            label={t("form.logo")}
            hint={t("form.logoHint")}
            error={msg(formState.errors.logoKey?.message)}
            value={logoKey ?? ""}
            initial={
              brand?.logoKey && brand.logoUrl ? { key: brand.logoKey, url: brand.logoUrl } : null
            }
            upload={uploadBrandLogoAction}
            onChange={(key) => setValue("logoKey", key, { shouldDirty: true })}
            onUploadingChange={setUploading}
            fit="contain"
          />

          {formState.errors.root?.message && (
            <p role="alert" className="text-sm text-error-foreground">
              {formState.errors.root.message}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="neutral" size="default" onClick={onClose}>
              {t("form.cancel")}
            </Button>
            <Button
              type="submit"
              size="default"
              disabled={formState.isSubmitting || uploading}
              aria-busy={formState.isSubmitting || undefined}
            >
              {brand ? t("form.save") : t("form.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
