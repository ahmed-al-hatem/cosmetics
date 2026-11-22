"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FolderTreeIcon,
  ImageIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  categoryFormSchema,
  type CategoryFormInput,
  type CategoryInput,
} from "@/features/catalog/schemas";
import type { AdminCategory } from "@/features/catalog/server/structure";
import {
  moveCategoryAction,
  saveCategoryAction,
  setCategoryActiveAction,
  uploadCategoryImageAction,
} from "@/features/catalog/server/structure-actions";
import { prepareProductImage } from "@/features/catalog/compress-product-image";
import { useRouter } from "@/i18n/navigation";
import { slugifyArabic } from "@/utils/arabic";
import { cn } from "@/utils/cn";
import { useAdminRun } from "./admin-product-controls";
import { AdminField, TEXTAREA } from "@/components/admin/admin-field";

/** النافذة المفتوحة: تصنيف جديد (مستوى أول أو تحت أب) أو تعديل */
type Editing = { kind: "new"; parentId: number | null } | { kind: "edit"; category: AdminCategory };

const ROOT = "root";

/**
 * التصنيفات (مستويين) — شجرة بكروت على الموبايل وسطح المكتب: ترتيب بأسهم، تعديل وإضافة بنافذة،
 * أرشفة بتأكيد. المؤرشف بيضل ظاهر هون بشارة (بيرجع بكبسة).
 */
export function AdminCategories({ categories }: { categories: AdminCategory[] }) {
  const t = useTranslations("admin.categories");
  const [editing, setEditing] = useState<Editing | null>(null);

  return (
    <div className="flex flex-col gap-3 px-3 py-3 md:max-w-3xl md:gap-4 md:px-6 md:py-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
        <Button
          type="button"
          size="default"
          className="shrink-0"
          onClick={() => setEditing({ kind: "new", parentId: null })}
        >
          <PlusIcon className="size-5" aria-hidden="true" />
          {t("new")}
        </Button>
      </div>

      {categories.length === 0 ? (
        <section className="rounded-xl border border-border bg-card">
          <EmptyState
            icon={FolderTreeIcon}
            title={t("empty.title")}
            description={t("empty.body")}
          />
        </section>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {categories.map((root, i) => (
            <li key={root.id} className="rounded-xl border border-border bg-card">
              <CategoryRow
                category={root}
                parent={null}
                first={i === 0}
                last={i === categories.length - 1}
                onEdit={() => setEditing({ kind: "edit", category: root })}
                onAddChild={() => setEditing({ kind: "new", parentId: root.id })}
              />
              {root.children.length > 0 && (
                <ul
                  aria-label={t("childrenOf", { name: root.name })}
                  className="ms-4 border-s-2 border-border ps-1"
                >
                  {root.children.map((child, j) => (
                    <li key={child.id} className="border-t border-border">
                      <CategoryRow
                        category={child}
                        parent={root}
                        first={j === 0}
                        last={j === root.children.length - 1}
                        onEdit={() => setEditing({ kind: "edit", category: child })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <CategoryDialog
          key={editing.kind === "edit" ? `e${editing.category.id}` : `n${editing.parentId}`}
          editing={editing}
          roots={categories}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CategoryRow({
  category,
  parent,
  first,
  last,
  onEdit,
  onAddChild,
}: {
  category: AdminCategory;
  parent: AdminCategory | null;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onAddChild?: () => void;
}) {
  const t = useTranslations("admin.categories");
  const { pending, run } = useAdminRun();
  const products =
    category.productCount + category.children.reduce((n, c) => n + c.productCount, 0);
  const path = parent ? `/${parent.slug}/${category.slug}` : `/${category.slug}`;

  const move = (direction: "up" | "down") =>
    run(() => moveCategoryAction({ categoryId: category.id, direction }), t("moved"));

  return (
    <div className={cn("flex flex-col gap-1.5 p-3", !category.isActive && "bg-muted/50")}>
      <div className="flex items-start gap-2">
        {parent === null && (
          <span className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
            {category.imageUrl ? (
              <Image src={category.imageUrl} alt="" fill sizes="48px" className="object-cover" />
            ) : (
              <ImageIcon
                className="absolute inset-0 m-auto size-5 text-faint"
                aria-label={t("noImage")}
              />
            )}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "text-[15px] leading-snug font-bold",
                !category.isActive && "text-muted-foreground",
              )}
            >
              {category.name}
            </span>
            {!category.isActive && (
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-foreground-soft">
                {t("archivedBadge")}
              </span>
            )}
          </span>
          {/* الـ slug عربي عادةً: الاتجاه من أول حرف (الشرطة المائلة محايدة) */}
          <span dir="auto" className="truncate text-start text-[13px] text-muted-foreground">
            {path}
          </span>
          <span className="text-[13px] text-foreground-soft">
            {t("products", { count: products })}
            {parent === null &&
              category.children.length > 0 &&
              ` · ${t("childrenCount", { count: category.children.length })}`}
          </span>
        </div>
        <div className="flex shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="disabled:text-faint"
            disabled={first || pending}
            aria-label={t("moveUp", { name: category.name })}
            onClick={() => move("up")}
          >
            <ArrowUpIcon className="size-5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="disabled:text-faint"
            disabled={last || pending}
            aria-label={t("moveDown", { name: category.name })}
            onClick={() => move("down")}
          >
            <ArrowDownIcon className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="-ms-1 flex flex-wrap items-center gap-x-4">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-11 px-1 font-bold"
          onClick={onEdit}
        >
          {t("edit")}
        </Button>
        {onAddChild && category.isActive && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-11 px-1 font-bold"
            onClick={onAddChild}
          >
            {t("addChild")}
          </Button>
        )}
        <ArchiveCategory category={category} />
      </div>
    </div>
  );
}

function ArchiveCategory({ category }: { category: AdminCategory }) {
  const t = useTranslations("admin.categories");
  const { pending, run } = useAdminRun();
  const [open, setOpen] = useState(false);
  const setActive = (active: boolean) => () =>
    setCategoryActiveAction({ categoryId: category.id, active });

  if (!category.isActive) {
    return (
      <Button
        type="button"
        variant="link"
        size="sm"
        disabled={pending}
        className="h-11 px-1 font-bold"
        onClick={() => run(setActive(true), t("restored"))}
      >
        {t("restore")}
      </Button>
    );
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-11 px-1 font-bold text-destructive hover:text-error-foreground"
        onClick={() => setOpen(true)}
      >
        {t("archive")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archiveDialog.title", { name: category.name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {category.children.length > 0 ? t("archiveDialog.bodyParent") : t("archiveDialog.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("archiveDialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() => run(setActive(false), t("archived"), () => setOpen(false))}
          >
            {t("archiveDialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const CATEGORY_FIELD_ERRORS: Partial<Record<string, FieldPath<CategoryFormInput>>> = {
  CATEGORY_SLUG_TAKEN: "slug",
  CATEGORY_PARENT_INVALID: "parentId",
  CATEGORY_THIRD_LEVEL: "parentId",
  CATEGORY_HAS_PRODUCTS: "parentId",
};

function CategoryDialog({
  editing,
  roots,
  onClose,
}: {
  editing: Editing;
  roots: AdminCategory[];
  onClose: () => void;
}) {
  const t = useTranslations("admin.categories");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();

  const category = editing.kind === "edit" ? editing.category : null;
  /** تصنيف إله أبناء بيضل مستوى أول (ما في مستوى ثالث) */
  const lockedRoot = category !== null && category.children.length > 0;
  const parentOptions = roots.filter((r) => r.id !== category?.id);

  const form = useForm<CategoryFormInput, unknown, CategoryInput>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      id: category?.id,
      name: category?.name ?? "",
      slug: category?.slug ?? "",
      parentId: category ? category.parentId : editing.kind === "new" ? editing.parentId : null,
      description: category?.description ?? "",
      metaTitle: category?.metaTitle ?? "",
      metaDescription: category?.metaDescription ?? "",
      imageKey: category?.imageKey ?? "",
    },
  });
  const { register, handleSubmit, getValues, setValue, setError, formState, control } = form;
  const [name, slug, parentId, imageKey] = useWatch({
    control,
    name: ["name", "slug", "parentId", "imageKey"],
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  /** key ← رابط المعاينة (الصورة الحالية + اللي انرفعت بهالنافذة) */
  const [urls, setUrls] = useState<Record<string, string>>(
    category?.imageKey && category.imageUrl ? { [category.imageKey]: category.imageUrl } : {},
  );
  const imageUrl = imageKey ? (urls[imageKey] ?? null) : null;

  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    form.clearErrors("imageKey");
    try {
      const prepared = await prepareProductImage(file);
      if (!prepared.ok) {
        setError("imageKey", {
          message:
            prepared.code === "UNREADABLE" ? t("form.imageUnreadable") : tErrors("IMAGE_TOO_LARGE"),
        });
        return;
      }
      const data = new FormData();
      data.set("file", prepared.file);
      const result = await uploadCategoryImageAction(data);
      if (!result.ok) {
        setError("imageKey", { message: tErrors(result.code as never) });
        return;
      }
      setUrls((u) => ({ ...u, [result.data.key]: result.data.url }));
      setValue("imageKey", result.data.key, { shouldDirty: true });
    } catch {
      setError("imageKey", { message: tErrors("UNKNOWN") });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  const autoSlug = slugifyArabic(name ?? "");
  const slugChanged = category !== null && slugifyArabic(slug || name) !== category.slug;

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  // الـ action بيتحقق من القيم الخام (z.input) — مش ناتج الـ schema (فيه null بدل "")
  async function onSubmit() {
    try {
      const result = await saveCategoryAction(getValues());
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [path, message] of Object.entries(result.fieldErrors)) {
            setError(path as FieldPath<CategoryFormInput>, { message });
          }
          return;
        }
        const field = CATEGORY_FIELD_ERRORS[result.code];
        const message = tErrors(result.code as never);
        setError(field ?? "root", { message });
        return;
      }
      toast.show(category ? t("saved") : t("created"));
      onClose();
      router.refresh();
    } catch {
      setError("root", { message: tErrors("UNKNOWN") });
    }
  }

  const title = category
    ? t("form.editTitle", { name: category.name })
    : parentId === null
      ? t("form.newTitle")
      : t("form.newChildTitle", { name: roots.find((r) => r.id === parentId)?.name ?? "" });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t("form.close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pe-10">{title}</DialogTitle>
          <DialogDescription>{t("form.description")}</DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <AdminField
            id="c-name"
            label={t("form.name")}
            error={msg(formState.errors.name?.message)}
          >
            <Input
              id="c-name"
              autoComplete="off"
              aria-invalid={!!formState.errors.name || undefined}
              className="h-12"
              {...register("name")}
            />
          </AdminField>

          <AdminField
            id="c-parent"
            label={t("form.parent")}
            hint={lockedRoot ? t("form.parentLocked") : undefined}
            error={msg(formState.errors.parentId?.message)}
          >
            <Select
              value={parentId === null || parentId === undefined ? ROOT : String(parentId)}
              disabled={lockedRoot}
              onValueChange={(v) =>
                setValue("parentId", v === ROOT ? null : Number(v), { shouldDirty: true })
              }
            >
              <SelectTrigger
                id="c-parent"
                aria-invalid={!!formState.errors.parentId || undefined}
                className="w-full data-[size=default]:h-12"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ROOT}>{t("form.noParent")}</SelectItem>
                {parentOptions.map((r) => (
                  <SelectItem key={r.id} value={String(r.id)}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </AdminField>

          <AdminField
            id="c-slug"
            label={t("form.slug")}
            hint={slugChanged ? t("form.slugChanged") : t("form.slugHint")}
            hintTone={slugChanged ? "warning" : undefined}
            error={msg(formState.errors.slug?.message)}
          >
            <Input
              id="c-slug"
              dir="auto"
              autoComplete="off"
              placeholder={autoSlug}
              aria-invalid={!!formState.errors.slug || undefined}
              className="h-12"
              {...register("slug")}
            />
          </AdminField>

          {(parentId === null || parentId === undefined) && (
            <AdminField
              id="c-image"
              label={t("form.image")}
              hint={t("form.imageHint")}
              error={msg(formState.errors.imageKey?.message)}
            >
              <div className="flex items-center gap-3">
                <span className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-muted">
                  {imageUrl ? (
                    <Image src={imageUrl} alt="" fill sizes="80px" className="object-cover" />
                  ) : (
                    <ImageIcon
                      className="absolute inset-0 m-auto size-6 text-faint"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => upload(e.target.files?.[0])}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    id="c-image"
                    type="button"
                    variant="outline"
                    size="default"
                    disabled={uploading}
                    aria-busy={uploading || undefined}
                    onClick={() => fileInput.current?.click()}
                  >
                    <ImageIcon className="size-5" aria-hidden="true" />
                    {uploading
                      ? t("form.imageUploading")
                      : imageUrl
                        ? t("form.imageReplace")
                        : t("form.imagePick")}
                  </Button>
                  {imageKey && (
                    <Button
                      type="button"
                      variant="neutral"
                      size="default"
                      disabled={uploading}
                      onClick={() => setValue("imageKey", "", { shouldDirty: true })}
                    >
                      <Trash2Icon className="size-5" aria-hidden="true" />
                      {t("form.imageRemove")}
                    </Button>
                  )}
                </div>
              </div>
            </AdminField>
          )}

          <AdminField
            id="c-description"
            label={t("form.descriptionField")}
            error={msg(formState.errors.description?.message)}
          >
            <textarea
              id="c-description"
              rows={3}
              className={TEXTAREA}
              aria-invalid={!!formState.errors.description || undefined}
              {...register("description")}
            />
          </AdminField>

          <details className="group rounded-lg border border-border px-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">
              {t("form.seo")}
            </summary>
            <div className="flex flex-col gap-4 pb-3">
              <AdminField
                id="c-meta-title"
                label={t("form.metaTitle")}
                hint={t("form.metaTitleHint")}
                error={msg(formState.errors.metaTitle?.message)}
              >
                <Input
                  id="c-meta-title"
                  className="h-12"
                  aria-invalid={!!formState.errors.metaTitle || undefined}
                  {...register("metaTitle")}
                />
              </AdminField>
              <AdminField
                id="c-meta-description"
                label={t("form.metaDescription")}
                hint={t("form.metaDescriptionHint")}
                error={msg(formState.errors.metaDescription?.message)}
              >
                <textarea
                  id="c-meta-description"
                  rows={2}
                  className={TEXTAREA}
                  aria-invalid={!!formState.errors.metaDescription || undefined}
                  {...register("metaDescription")}
                />
              </AdminField>
            </div>
          </details>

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
              {category ? t("form.save") : t("form.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
