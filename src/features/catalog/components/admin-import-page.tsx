"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { DownloadIcon, FileSpreadsheetIcon, UploadIcon } from "lucide-react";
import { downloadBase64 } from "@/components/admin/download-file";
import { Banner } from "@/components/states/banner";
import { useToast } from "@/components/states/toast";
import { Button } from "@/components/ui/button";
import { IMPORT_MAX_ROWS } from "@/features/catalog/import";
import {
  checkProductImportAction,
  downloadImportTemplateAction,
  runProductImportAction,
  type ImportCheck,
} from "@/features/catalog/server/import-actions";
import { Link, useRouter } from "@/i18n/navigation";

type Failure = { code: string; details?: unknown };

/**
 * استيراد المنتجات (canvas `A-Import`): القالب، اختيار الملف وفحصه، نتيجة الفحص (جاهز / أخطاء بجدول
 * الصف والمنتج والمشكلة)، ملف الأخطاء، والاستيراد. الملف بيضل بالمتصفح بين الفحص والاستيراد.
 */
export function AdminImportPage() {
  const t = useTranslations("admin.import");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ imported: number; left: number } | null>(null);
  const [checking, startCheck] = useTransition();
  const [importing, startImport] = useTransition();
  const [templating, startTemplate] = useTransition();

  const errorText = (r: Failure) => {
    const details = (r.details ?? {}) as Record<string, unknown>;
    const values: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(details)) {
      values[k] = Array.isArray(v) ? v.join("، ") : (v as string | number);
    }
    return tErrors.has(r.code as never)
      ? tErrors(r.code as never, values as never)
      : tErrors("UNKNOWN");
  };

  const pick = (next: File | null) => {
    setFile(next);
    setCheck(null);
    setError(null);
    setDone(null);
  };

  const runCheck = () => {
    if (!file) return;
    startCheck(async () => {
      const data = new FormData();
      data.set("file", file);
      try {
        const result = await checkProductImportAction(data);
        if (result.ok) {
          setCheck(result.data);
          setError(null);
        } else {
          setCheck(null);
          setError(errorText(result));
        }
      } catch {
        setError(tErrors("UNKNOWN"));
      }
    });
  };

  const runImport = () => {
    if (!file || !check) return;
    startImport(async () => {
      const data = new FormData();
      data.set("file", file);
      data.set("planHash", check.planHash);
      try {
        const result = await runProductImportAction(data);
        if (result.ok) {
          const left = check.errorRows;
          setDone({ imported: result.data.readyRows, left });
          setCheck(null);
          setFile(null);
          if (inputRef.current) inputRef.current.value = "";
          toast.show(t("done", { count: result.data.readyRows }));
          router.refresh();
        } else {
          if (result.code === "IMPORT_CHANGED") setCheck(null);
          toast.error(errorText(result));
        }
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  };

  const downloadTemplate = () => {
    startTemplate(async () => {
      try {
        const result = await downloadImportTemplateAction();
        if (result.ok) downloadBase64(result.data.file, t("templateName"));
        else toast.error(errorText(result));
      } catch {
        toast.error(tErrors("UNKNOWN"));
      }
    });
  };

  return (
    <div className="flex flex-col gap-3 p-3 md:max-w-4xl md:gap-4 md:px-6 md:py-4">
      {done && (
        <Banner
          tone="success"
          action={
            <Button asChild variant="link" size="default" className="px-2">
              <Link href={{ pathname: "/admin/products", query: { tab: "draft" } }}>
                {t("doneLink")}
              </Link>
            </Button>
          }
        >
          {t("done", { count: done.imported })}
          {done.left > 0 && <> {t("doneErrors", { count: done.left })}</>}
        </Banner>
      )}

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-base leading-snug font-bold">{t("steps.title")}</h2>
        <ol className="flex list-decimal flex-col gap-1.5 ps-5 text-sm leading-relaxed">
          <li>{t("steps.template")}</li>
          <li>{t("steps.check")}</li>
          <li>{t("steps.import")}</li>
        </ol>
        <div>
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={downloadTemplate}
            disabled={templating}
            aria-busy={templating || undefined}
          >
            <DownloadIcon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            {t("template")}
          </Button>
        </div>
        <details className="group rounded-lg bg-muted/60 px-3 py-2 text-sm">
          <summary className="flex min-h-9 cursor-pointer items-center font-bold">
            {t("rules.title")}
          </summary>
          <ul className="flex list-disc flex-col gap-1 ps-5 pb-1 leading-relaxed">
            {(["sku", "draft", "stock", "category", "sizes"] as const).map((k) => (
              <li key={k}>{t(`rules.${k}`)}</li>
            ))}
          </ul>
        </details>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <label htmlFor={inputId} className="text-[13px] font-bold">
          {t("file.label")}
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="neutral"
            size="default"
            onClick={() => inputRef.current?.click()}
          >
            <UploadIcon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            {file ? t("file.change") : t("file.choose")}
          </Button>
          {file && (
            <span className="flex min-w-0 items-center gap-1.5 text-sm">
              <FileSpreadsheetIcon
                className="size-[18px] shrink-0 text-primary"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <bdi dir="auto" className="truncate">
                {file.name}
              </bdi>
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("file.hint", { max: IMPORT_MAX_ROWS })}</p>
        {error && <Banner tone="error">{error}</Banner>}
        <div>
          <Button
            type="button"
            size="default"
            onClick={runCheck}
            disabled={!file || checking || importing}
            aria-busy={checking || undefined}
          >
            {checking ? t("file.checking") : t("file.check")}
          </Button>
        </div>
      </section>

      {check && (
        <ImportResult
          check={check}
          importing={importing}
          onImport={runImport}
          onClose={() => setCheck(null)}
        />
      )}
    </div>
  );
}

function ImportResult({
  check,
  importing,
  onImport,
  onClose,
}: {
  check: ImportCheck;
  importing: boolean;
  onImport: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("admin.import");
  const tp = useTranslations("admin.import.problems");
  const more = check.errorRows - check.errors.length;

  return (
    <section
      aria-labelledby="import-result-title"
      className="flex animate-rise flex-col gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="import-result-title" className="text-base leading-snug font-bold">
          {t("result.title")}
        </h2>
        <Button type="button" variant="link" size="default" onClick={onClose}>
          {t("result.close")}
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex-[1_1_200px] rounded-xl bg-accent p-3">
          <div className="text-2xl font-bold tabular-nums">{check.readyRows}</div>
          <div className="text-sm">{t("result.ready", { count: check.readyRows })}</div>
        </div>
        <div className="flex-[1_1_200px] rounded-xl bg-error p-3 text-error-foreground">
          <div className="text-2xl font-bold tabular-nums">{check.errorRows}</div>
          <div className="text-sm">{t("result.errors", { count: check.errorRows })}</div>
        </div>
      </div>
      {check.readyRows > 0 && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("result.summary", check.summary)}
        </p>
      )}

      {check.errors.length > 0 && (
        <div role="table" aria-label={t("result.tableLabel")} className="rounded-xl border">
          <div
            role="row"
            className="grid grid-cols-[56px_minmax(0,1fr)] border-b bg-muted/60 text-xs font-bold text-muted-foreground md:grid-cols-[70px_minmax(0,1fr)_minmax(0,1.4fr)]"
          >
            <span role="columnheader" className="px-3 py-2.5">
              {t("result.row")}
            </span>
            <span role="columnheader" className="px-3 py-2.5 max-md:sr-only">
              {t("result.product")}
            </span>
            <span role="columnheader" className="px-3 py-2.5 max-md:hidden">
              {t("result.problem")}
            </span>
          </div>
          {check.errors.map((e) => (
            <div
              key={e.row}
              role="row"
              className="grid grid-cols-[56px_minmax(0,1fr)] border-b text-sm last:border-b-0 md:grid-cols-[70px_minmax(0,1fr)_minmax(0,1.4fr)]"
            >
              <span role="cell" className="px-3 py-2.5 tabular-nums max-md:row-span-2">
                {e.row}
              </span>
              <span role="cell" className="px-3 pt-2.5 font-bold md:py-2.5 md:font-normal">
                <bdi dir="auto">{e.product || "—"}</bdi>
              </span>
              <span
                role="cell"
                className="px-3 pb-2.5 leading-relaxed text-error-foreground md:py-2.5"
              >
                {e.problems.map((p) => tp(p.code, (p.values ?? {}) as never)).join(" ")}
              </span>
            </div>
          ))}
        </div>
      )}
      {more > 0 && (
        <p className="text-sm text-muted-foreground">{t("result.more", { count: more })}</p>
      )}
      {check.readyRows === 0 && <Banner tone="warning">{t("result.noneReady")}</Banner>}

      <div className="flex flex-wrap justify-end gap-2">
        {check.errorFile && (
          <Button
            type="button"
            variant="outline"
            size="default"
            onClick={() => downloadBase64(check.errorFile!, t("result.errorFileName"))}
          >
            <DownloadIcon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            {t("result.errorFile")}
          </Button>
        )}
        {check.readyRows > 0 && (
          <Button
            type="button"
            size="default"
            onClick={onImport}
            disabled={importing}
            aria-busy={importing || undefined}
          >
            {importing ? t("result.importing") : t("result.import", { count: check.readyRows })}
          </Button>
        )}
      </div>
    </section>
  );
}
