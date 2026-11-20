"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { SearchIcon, StarIcon } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { adminProductsHref, type AdminProductsQuery } from "@/features/catalog/admin";
import {
  setProductFeaturedAction,
  setProductStatusAction,
} from "@/features/catalog/server/admin-actions";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

/** البحث بقائمة المنتجات — بيكتب بالرابط والسيرفر بيرجع القائمة (أول صفحة، التبويب بيضل) */
export function AdminProductsSearch({ query }: { query: AdminProductsQuery }) {
  const t = useTranslations("admin.products.search");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(query.q);

  return (
    <form
      role="search"
      aria-busy={pending || undefined}
      className="flex flex-col gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => {
          router.replace({
            pathname: "/admin/products",
            query: adminProductsHref({ ...query, q: q.trim(), page: 1 }),
          });
        });
      }}
    >
      <label htmlFor="admin-products-q" className="text-[13px] font-bold max-md:sr-only">
        {t("label")}
      </label>
      <div className="relative">
        <SearchIcon
          className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <Input
          id="admin-products-q"
          type="search"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("placeholder")}
          className="h-11 ps-11 max-md:rounded-full"
        />
      </div>
      <button type="submit" className="sr-only">
        {t("submit")}
      </button>
    </form>
  );
}

type Result = { ok: true } | { ok: false; code: string };

/** action بسيط (بدون فورم): toast بالنتيجة و `router.refresh()` بعد النجاح */
export function useAdminRun() {
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<Result>, done: string, onDone?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(done);
        onDone?.();
        router.refresh();
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  }
  return { pending, run };
}

/**
 * «مميز»: نجمة على الموبايل (canvas `M-Products`)، مفتاح بالجدول (canvas `A-Products`).
 * الحالة بتتغيّر فوراً بالواجهة وبترجع إذا فشل الحفظ.
 */
export function FeaturedToggle({
  productId,
  name,
  featured,
  appearance,
}: {
  productId: number;
  name: string;
  featured: boolean;
  appearance: "star" | "switch";
}) {
  const t = useTranslations("admin.products");
  const { pending, run } = useAdminRun();
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const on = optimistic ?? featured;
  const label = on ? t("featuredRemove", { name }) : t("featuredAdd", { name });

  function toggle() {
    const next = !on;
    setOptimistic(next);
    run(
      async () => {
        const r = await setProductFeaturedAction({ productId, featured: next });
        if (!r.ok) setOptimistic(null);
        return r;
      },
      next ? t("featuredAdded") : t("featuredRemoved"),
      () => setOptimistic(null),
    );
  }

  if (appearance === "star") {
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-label={label}
        disabled={pending}
        onClick={toggle}
        className={cn(
          "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted",
          on ? "text-buy" : "text-faint",
        )}
      >
        <StarIcon
          className="size-6"
          strokeWidth={1.6}
          fill={on ? "currentColor" : "none"}
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={pending}
      onClick={toggle}
      className="flex h-11 w-12 cursor-pointer items-center"
    >
      <span
        className={cn(
          "flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200",
          on ? "justify-end bg-primary" : "justify-start bg-input",
        )}
      >
        <span className="size-5 rounded-full bg-background" />
      </span>
    </button>
  );
}

/** أرشفة (بتأكيد — بيختفي من المتجر) أو إرجاع المؤرشف كمسودة */
export function ArchiveButton({
  productId,
  name,
  archived,
  className,
}: {
  productId: number;
  name: string;
  archived: boolean;
  className?: string;
}) {
  const t = useTranslations("admin.products");
  const { pending, run } = useAdminRun();
  const [open, setOpen] = useState(false);

  if (archived) {
    return (
      <Button
        type="button"
        variant="link"
        size="sm"
        disabled={pending}
        className={cn("h-11 font-bold", className)}
        onClick={() =>
          run(() => setProductStatusAction({ productId, status: "draft" }), t("restored"))
        }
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
        className={cn("h-11 font-bold text-destructive hover:text-error-foreground", className)}
        onClick={() => setOpen(true)}
      >
        {t("archive")}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("archiveDialog.title", { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("archiveDialog.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("archiveDialog.cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() =>
              run(
                () => setProductStatusAction({ productId, status: "archived" }),
                t("archived"),
                () => setOpen(false),
              )
            }
          >
            {t("archiveDialog.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
