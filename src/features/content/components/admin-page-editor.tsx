"use client";

import { useEffect, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLinkIcon } from "lucide-react";
import { AdminField, TEXTAREA } from "@/components/admin/admin-field";
import { Section } from "@/components/admin/admin-section";
import { Banner } from "@/components/states/banner";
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
import { Link, useRouter } from "@/i18n/navigation";
import { slugifyArabic } from "@/utils/arabic";
import { cn } from "@/utils/cn";
import { formatDateTime } from "@/utils/format";
import {
  contentPageHref,
  hasUnfilledFields,
  isConsentDoc,
  PAGE_BODY_MAX,
  PAGE_TITLE_MAX,
} from "../pages";
import { pageFormSchema, type PageFormInput, type PageInput } from "../schemas";
import {
  deletePageAction,
  discardPageDraftAction,
  savePageAction,
  setPageStatusAction,
  type PageResult,
} from "../server/actions";
import type { AdminPage } from "../server/pages";

// المعاينة بنفس عرض المتجر (react-markdown) — بس بالمتصفح، خارج الـ bundle الأولي
const MarkdownPreview = dynamic(() => import("./markdown-body"), { ssr: false });

/**
 * محرّر صفحة محتوى (`/admin/pages/new`، `/admin/pages/[id]`): العنوان، الرابط (صفحات المالك)،
 * Markdown مع معاينة حيّة. «حفظ كمسودة» ما بيغيّر الموقع لصفحة منشورة؛ «نشر» بيطلع فوراً.
 * صفحات النظام: رابط ثابت وما بتنحذف؛ عقد البيع و KVKK ما بيتوقفوا (موافقة الـ checkout).
 */
export function AdminPageEditor({ page }: { page: AdminPage | null }) {
  const t = useTranslations("admin.pages");
  const tv = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [view, setView] = useState<"write" | "preview">("write");

  const hasDraft = page !== null && (page.draftTitle !== null || page.draftBody !== null);
  const values = (p: AdminPage | null): PageFormInput => ({
    id: p?.id,
    title: p ? (p.draftTitle ?? p.title) : "",
    slug: p?.slug ?? "",
    body: p ? (p.draftBody ?? p.body) : "",
    intent: "draft",
  });

  const { register, handleSubmit, getValues, setValue, setError, reset, formState, control } =
    useForm<PageFormInput, unknown, PageInput>({
      resolver: zodResolver(pageFormSchema),
      defaultValues: values(page),
    });
  const [title, slug, body] = useWatch({ control, name: ["title", "slug", "body"] });
  const isSystem = page?.isLegal ?? false;
  const live = page?.status === "published";
  const previewSlug = slugifyArabic(slug || title || "");

  // تعديلات ما انحفظت ← تنبيه المتصفح قبل ما تطلع
  useEffect(() => {
    if (!formState.isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [formState.isDirty]);

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith("invalid_") ? tv(m as never) : m;

  async function submit(intent: "draft" | "publish") {
    setValue("intent", intent);
    await handleSubmit(async () => {
      try {
        // الـ action بيتحقق من القيم الخام (z.input)
        const result = await savePageAction({ ...getValues(), intent });
        if (!result.ok) {
          if (result.fieldErrors) {
            for (const [path, message] of Object.entries(result.fieldErrors)) {
              setError(path as FieldPath<PageFormInput>, { message });
            }
            return;
          }
          setError(result.code === "PAGE_SLUG_TAKEN" ? "slug" : "root", {
            message: tErrors(result.code as never),
          });
          return;
        }
        toast.show(intent === "publish" ? t("published") : t("savedDraft"));
        reset(getValues());
        if (!page)
          router.replace({ pathname: "/admin/pages/[id]", params: { id: String(result.data.id) } });
        else router.refresh();
      } catch {
        setError("root", { message: tErrors("UNKNOWN") });
      }
    })();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit("draft");
      }}
      className="flex flex-col gap-3 px-3 py-3 md:gap-4 md:px-6 md:py-4 lg:max-w-6xl"
    >
      {hasDraft && page && (
        <DraftBanner
          page={page}
          onDiscarded={() => reset(values({ ...page, draftTitle: null, draftBody: null }))}
        />
      )}
      {page?.status === "disabled" && <Banner tone="warning">{t("disabledNote")}</Banner>}

      <Section
        title={t("form.details")}
        hint={
          page
            ? page.updatedByName
              ? t("updatedBy", { when: formatDateTime(page.updatedAt), name: page.updatedByName })
              : t("updatedAt", { when: formatDateTime(page.updatedAt) })
            : undefined
        }
        aside={
          live && page ? (
            <Link
              href={contentPageHref(page)}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-bold text-link underline-offset-4 hover:underline"
            >
              {t("view")}
              <ExternalLinkIcon className="size-4" aria-hidden="true" />
            </Link>
          ) : undefined
        }
      >
        <AdminField
          id="p-title"
          label={t("form.title")}
          error={msg(formState.errors.title?.message)}
        >
          <Input
            id="p-title"
            autoComplete="off"
            maxLength={PAGE_TITLE_MAX}
            aria-invalid={!!formState.errors.title || undefined}
            className="h-12"
            {...register("title")}
          />
        </AdminField>

        {isSystem ? (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {t("form.systemSlug")}
          </p>
        ) : (
          <AdminField
            id="p-slug"
            label={t("form.slug")}
            hint={
              <>
                {t("form.slugHint")}{" "}
                <bdi dir="ltr" className="font-medium text-foreground-soft">
                  /{t("form.slugPrefix")}/{previewSlug || "…"}
                </bdi>
              </>
            }
            error={msg(formState.errors.slug?.message)}
          >
            <Input
              id="p-slug"
              autoComplete="off"
              placeholder={slugifyArabic(title ?? "")}
              aria-invalid={!!formState.errors.slug || undefined}
              className="h-12"
              {...register("slug")}
            />
          </AdminField>
        )}
      </Section>

      <Section title={t("form.body")} hint={t("form.bodyHint")}>
        {/* موبايل: تبويب كتابة/معاينة؛ شاشة عريضة: جنب بعض */}
        <div
          role="tablist"
          aria-label={t("form.body")}
          className="flex w-fit gap-1 rounded-full bg-muted p-1 lg:hidden"
        >
          {(["write", "preview"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn(
                "flex h-10 items-center rounded-full px-4 text-sm transition-colors",
                view === v
                  ? "bg-background font-bold text-foreground shadow-sm"
                  : "text-foreground-soft hover:text-foreground",
              )}
            >
              {t(`form.${v}`)}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cn("flex min-w-0 flex-col gap-1.5", view !== "write" && "max-lg:hidden")}>
            <label htmlFor="p-body" className="sr-only">
              {t("form.body")}
            </label>
            <textarea
              id="p-body"
              rows={22}
              maxLength={PAGE_BODY_MAX}
              aria-invalid={!!formState.errors.body || undefined}
              className={cn(TEXTAREA, "min-h-80 font-mono text-sm")}
              {...register("body")}
            />
            {formState.errors.body?.message ? (
              <p role="alert" className="text-[13px] text-error-foreground">
                {msg(formState.errors.body.message)}
              </p>
            ) : (
              hasUnfilledFields(body ?? "") && (
                <p className="text-[13px] leading-relaxed text-warning-foreground">
                  {t("form.unfilled")}
                </p>
              )
            )}
          </div>

          <div
            className={cn(
              "flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-background p-4",
              view !== "preview" && "max-lg:hidden",
            )}
            aria-label={t("form.preview")}
          >
            <p className="text-xs font-bold text-muted-foreground">{t("form.preview")}</p>
            <h2 className="text-title leading-snug font-bold">{title}</h2>
            {body?.trim() ? (
              <MarkdownPreview markdown={body} />
            ) : (
              <p className="text-sm text-muted-foreground">{t("form.previewEmpty")}</p>
            )}
          </div>
        </div>
      </Section>

      {page && <PageStatusActions page={page} />}

      {formState.errors.root?.message && (
        <p role="alert" className="text-sm text-error-foreground">
          {formState.errors.root.message}
        </p>
      )}

      <div className="sticky bottom-0 z-20 -mx-3 flex flex-col gap-1.5 border-t border-border bg-background px-3 pt-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(24,27,31,.06)] md:mx-0 md:rounded-xl md:border md:px-3.5">
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {live ? t("form.liveHint") : t("form.draftHint")}
        </p>
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="neutral"
            size="default"
            className="flex-1 md:flex-none"
            disabled={formState.isSubmitting}
          >
            {t("form.saveDraft")}
          </Button>
          <Button
            type="button"
            size="default"
            className="flex-1 md:flex-none"
            disabled={formState.isSubmitting}
            aria-busy={formState.isSubmitting || undefined}
            onClick={() => void submit("publish")}
          >
            {t("form.publish")}
          </Button>
        </div>
      </div>
    </form>
  );
}

/** تشغيل action بدون فورم (إيقاف، حذف، مسح المسودة): toast ثم تحديث */
function useRun() {
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<PageResult>, done: string, onDone?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(tErrors(result.code as never));
          return;
        }
        toast.show(done);
        if (onDone) onDone();
        else router.refresh();
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  }
  return { pending, run };
}

function DraftBanner({ page, onDiscarded }: { page: AdminPage; onDiscarded: () => void }) {
  const t = useTranslations("admin.pages");
  const { pending, run } = useRun();
  const router = useRouter();
  return (
    <Banner
      tone="warning"
      action={
        <Confirm
          trigger={t("discard.action")}
          title={t("discard.title")}
          body={t("discard.body")}
          confirm={t("discard.confirm")}
          pending={pending}
          onConfirm={(close) =>
            run(
              () => discardPageDraftAction({ id: page.id }),
              t("discard.done"),
              () => {
                close();
                onDiscarded();
                router.refresh();
              },
            )
          }
        />
      }
    >
      {t("draftNote")}
    </Banner>
  );
}

function PageStatusActions({ page }: { page: AdminPage }) {
  const t = useTranslations("admin.pages");
  const { pending, run } = useRun();
  const router = useRouter();
  const locked = page.isLegal && isConsentDoc(page.slug);

  return (
    <Section title={t("manage.title")} hint={locked ? t("manage.consentLocked") : undefined}>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {page.status === "published" && !locked && (
          <Confirm
            trigger={t("manage.disable")}
            title={t("manage.disableTitle")}
            body={t("manage.disableBody")}
            confirm={t("manage.disable")}
            pending={pending}
            onConfirm={(close) =>
              run(
                () => setPageStatusAction({ id: page.id, status: "disabled" }),
                t("manage.disabled"),
                () => {
                  close();
                  router.refresh();
                },
              )
            }
          />
        )}
        {page.status === "disabled" && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-11 px-1 font-bold"
            disabled={pending}
            onClick={() =>
              run(
                () => setPageStatusAction({ id: page.id, status: "published" }),
                t("manage.enabled"),
              )
            }
          >
            {t("manage.enable")}
          </Button>
        )}
        {!page.isLegal && (
          <Confirm
            destructive
            trigger={t("manage.delete")}
            title={t("manage.deleteTitle")}
            body={t("manage.deleteBody")}
            confirm={t("manage.delete")}
            pending={pending}
            onConfirm={(close) =>
              run(
                () => deletePageAction({ id: page.id }),
                t("manage.deleted"),
                () => {
                  close();
                  router.replace("/admin/pages");
                },
              )
            }
          />
        )}
        {page.isLegal && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">{t("manage.system")}</p>
        )}
      </div>
    </Section>
  );
}

function Confirm({
  trigger,
  title,
  body,
  confirm,
  pending,
  destructive,
  onConfirm,
}: {
  trigger: string;
  title: string;
  body: string;
  confirm: string;
  pending: boolean;
  destructive?: boolean;
  onConfirm: (close: () => void) => void;
}) {
  const t = useTranslations("admin.pages");
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="link"
        size="sm"
        className={cn(
          "h-11 px-1 font-bold",
          destructive && "text-destructive hover:text-error-foreground",
        )}
        onClick={() => setOpen(true)}
      >
        {trigger}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            size="default"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() => onConfirm(() => setOpen(false))}
          >
            {confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
