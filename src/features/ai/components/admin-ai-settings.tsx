"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2Icon,
  KeyRoundIcon,
  LoaderCircleIcon,
  PlugZapIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from "lucide-react";
import { AdminField, TEXTAREA } from "@/components/admin/admin-field";
import { Section, Switch } from "@/components/admin/admin-section";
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
import { Badge } from "@/components/ui/badge";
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
import { REASONING_EFFORTS, type ReasoningEffort } from "@/config/ai";
import { AI_LIMITS, AI_MODEL_SUGGESTIONS, AI_PROVIDERS, type AiSource } from "@/features/ai/config";
import {
  aiKeySchema,
  aiSettingsSchema,
  type AiSettingsFormInput,
  type AiSettingsInput,
} from "@/features/ai/schemas";
import {
  clearAiKeyAction,
  saveAiSettingsAction,
  setAiKeyAction,
  testAiConnectionAction,
} from "@/features/ai/server/actions";
import type { AiSettingsPageData, AiTestResult } from "@/features/ai/server/settings";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime } from "@/utils/format";

const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring aria-invalid:border-destructive";

function toFormValues(s: AiSettingsPageData["settings"]): AiSettingsFormInput {
  return {
    enabled: s.enabled,
    baseUrl: s.baseUrl ?? "",
    model: s.model ?? "",
    fallbackModel: s.fallbackModel ?? "",
    reasoningEffort: s.reasoningEffort ?? "",
    timeoutSec: s.timeoutSec,
    retry: s.retry,
    ratePer10Min: s.ratePer10Min,
    instructions: s.instructions,
    blockedTerms: s.blockedTerms.join("\n"),
  };
}

/**
 * `/admin/settings/ai` — اتصال المساعد (لوحة ثم متغيرات البيئة)، سلوكه، حمايته وحدوده.
 * المفتاح لحاله (نافذة، بينحفظ فوراً، ما بينقرا). الفورم الباقي بيتحفظ بزر واحد.
 */
export function AdminAiSettings({ data }: { data: AiSettingsPageData }) {
  const t = useTranslations("admin.ai");
  const tErrors = useTranslations("errors");
  const tv = useTranslations("validation");
  const toast = useToast();
  const router = useRouter();
  const [saving, startSaving] = useTransition();

  const form = useForm<AiSettingsFormInput, unknown, AiSettingsInput>({
    resolver: zodResolver(aiSettingsSchema),
    defaultValues: toFormValues(data.settings),
  });
  const { register, control, setValue, formState } = form;
  const [enabled, retry, baseUrl, instructions] = useWatch({
    control,
    name: ["enabled", "retry", "baseUrl", "instructions"],
  });

  const err = (path: keyof AiSettingsFormInput) => {
    const message = formState.errors[path]?.message;
    // مفاتيح validation.* (invalid_…) من الـ schema؛ الباقي رسائل Zod معرّبة جاهزة
    return message?.startsWith("invalid_") ? tv(message as never) : message;
  };

  const provider =
    AI_PROVIDERS.find((p) => p.baseUrl === (baseUrl || data.env.baseUrl))?.id ?? "custom";

  // الـ action بيتحقق بنفس الـ schema من القيم الخام (مش ناتج التحويل: الكلمات نص، والفاضي "")
  function onSubmit() {
    startSaving(async () => {
      const result = await saveAiSettingsAction(form.getValues());
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
          form.setError(path as keyof AiSettingsFormInput, { message });
        }
        if (result.code !== "INVALID_INPUT") toast.error(tErrors(result.code));
        return;
      }
      form.reset(form.getValues());
      toast.show(t("saved"));
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit, () => toast.error(t("invalid")))}
      className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3 pb-28 md:gap-4 md:px-6 md:py-4"
      noValidate
    >
      <StatusBanner
        ready={data.ready}
        enabled={data.settings.enabled}
        keySource={data.key.source}
      />

      {/* ── الاتصال ── */}
      <Section title={t("connection.title")} hint={t("connection.hint")}>
        <AdminField id="ai-provider" label={t("connection.provider")}>
          <select
            id="ai-provider"
            className={SELECT}
            value={provider}
            onChange={(e) => {
              const p = AI_PROVIDERS.find((x) => x.id === e.target.value);
              setValue("baseUrl", p ? p.baseUrl : "", { shouldDirty: true });
            }}
          >
            {AI_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {t(`connection.providers.${p.id}`)}
              </option>
            ))}
            <option value="custom">{t("connection.providers.custom")}</option>
          </select>
        </AdminField>

        <AdminField
          id="ai-base-url"
          label={t("connection.baseUrl")}
          hint={<SourceHint source={data.sources.baseUrl} envValue={data.env.baseUrl} />}
          error={err("baseUrl")}
        >
          <Input
            id="ai-base-url"
            dir="ltr"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={data.env.baseUrl ?? "https://…"}
            aria-invalid={!!err("baseUrl") || undefined}
            {...register("baseUrl")}
          />
        </AdminField>

        <div className="grid gap-3 md:grid-cols-2">
          <AdminField
            id="ai-model"
            label={t("connection.model")}
            hint={<SourceHint source={data.sources.model} envValue={data.env.model} />}
            error={err("model")}
          >
            <Input
              id="ai-model"
              dir="ltr"
              list="ai-model-suggestions"
              autoComplete="off"
              spellCheck={false}
              placeholder={data.env.model ?? "gemini-…"}
              aria-invalid={!!err("model") || undefined}
              {...register("model")}
            />
          </AdminField>
          <AdminField
            id="ai-fallback"
            label={t("connection.fallbackModel")}
            hint={
              <SourceHint
                source={data.sources.fallbackModel}
                envValue={data.env.fallbackModel}
                noneText={t("connection.fallbackNone")}
              />
            }
            error={err("fallbackModel")}
          >
            <Input
              id="ai-fallback"
              dir="ltr"
              list="ai-model-suggestions"
              autoComplete="off"
              spellCheck={false}
              placeholder={data.env.fallbackModel ?? t("connection.fallbackPlaceholder")}
              aria-invalid={!!err("fallbackModel") || undefined}
              {...register("fallbackModel")}
            />
          </AdminField>
        </div>
        <datalist id="ai-model-suggestions">
          {AI_MODEL_SUGGESTIONS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>

        <AdminField
          id="ai-effort"
          label={t("connection.reasoningEffort")}
          hint={t("connection.reasoningHint")}
        >
          <select id="ai-effort" className={SELECT} {...register("reasoningEffort")}>
            <option value="">
              {data.env.reasoningEffort
                ? t("connection.effortInherit", {
                    value: t(`connection.efforts.${data.env.reasoningEffort as ReasoningEffort}`),
                  })
                : t("connection.effortOff")}
            </option>
            {REASONING_EFFORTS.map((e) => (
              <option key={e} value={e}>
                {t(`connection.efforts.${e}`)}
              </option>
            ))}
          </select>
        </AdminField>

        <ApiKeyCard status={data.key} />
        <ConnectionTest dirty={formState.isDirty} />
      </Section>

      {/* ── السلوك ── */}
      <Section
        title={t("behaviour.title")}
        hint={t("behaviour.hint")}
        aside={
          <Switch
            checked={enabled}
            label={t("behaviour.enabled")}
            onChange={(next) => setValue("enabled", next, { shouldDirty: true })}
          />
        }
      >
        {!enabled && (
          <p className="rounded-xl bg-warning px-3 py-2.5 text-[13px] leading-relaxed text-warning-foreground">
            {t("behaviour.disabledNote")}
          </p>
        )}
        <div className="flex flex-col gap-1.5 rounded-xl bg-surface px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
            {t("behaviour.fixedTitle")}
          </p>
          <ul className="flex list-disc flex-col gap-0.5 ps-5 text-[13px] leading-relaxed text-foreground-soft">
            <li>{t("behaviour.fixed.claims")}</li>
            <li>{t("behaviour.fixed.facts")}</li>
            <li>{t("behaviour.fixed.plain")}</li>
            <li>{t("behaviour.fixed.data")}</li>
          </ul>
        </div>
        <AdminField
          id="ai-instructions"
          label={t("behaviour.instructions")}
          hint={t("behaviour.instructionsHint", {
            n: (instructions ?? "").length,
            max: AI_LIMITS.instructionsMax,
          })}
          error={err("instructions")}
        >
          <textarea
            id="ai-instructions"
            rows={4}
            dir="auto"
            maxLength={AI_LIMITS.instructionsMax}
            placeholder={t("behaviour.instructionsPlaceholder")}
            className={TEXTAREA}
            aria-invalid={!!err("instructions") || undefined}
            {...register("instructions")}
          />
        </AdminField>
      </Section>

      {/* ── الحماية والحدود ── */}
      <Section title={t("limits.title")} hint={t("limits.hint")}>
        <AdminField
          id="ai-terms"
          label={t("limits.blockedTerms")}
          hint={t("limits.blockedTermsHint", { max: AI_LIMITS.blockedTermsMax })}
          error={err("blockedTerms")}
        >
          <textarea
            id="ai-terms"
            rows={3}
            dir="auto"
            placeholder={t("limits.blockedTermsPlaceholder")}
            className={TEXTAREA}
            aria-invalid={!!err("blockedTerms") || undefined}
            {...register("blockedTerms")}
          />
        </AdminField>
        <div className="grid gap-3 md:grid-cols-2">
          <AdminField
            id="ai-rate"
            label={t("limits.rate")}
            hint={t("limits.rateHint", AI_LIMITS.ratePer10Min)}
            error={err("ratePer10Min")}
          >
            <Input
              id="ai-rate"
              type="number"
              dir="ltr"
              inputMode="numeric"
              min={AI_LIMITS.ratePer10Min.min}
              max={AI_LIMITS.ratePer10Min.max}
              aria-invalid={!!err("ratePer10Min") || undefined}
              {...register("ratePer10Min", { valueAsNumber: true })}
            />
          </AdminField>
          <AdminField
            id="ai-timeout"
            label={t("limits.timeout")}
            hint={t("limits.timeoutHint", AI_LIMITS.timeoutSec)}
            error={err("timeoutSec")}
          >
            <Input
              id="ai-timeout"
              type="number"
              dir="ltr"
              inputMode="numeric"
              min={AI_LIMITS.timeoutSec.min}
              max={AI_LIMITS.timeoutSec.max}
              aria-invalid={!!err("timeoutSec") || undefined}
              {...register("timeoutSec", { valueAsNumber: true })}
            />
          </AdminField>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-bold">{t("limits.retry")}</span>
            <span className="text-[13px] leading-relaxed text-muted-foreground">
              {t("limits.retryHint")}
            </span>
          </div>
          <Switch
            checked={retry}
            label={t("limits.retry")}
            onChange={(next) => setValue("retry", next, { shouldDirty: true })}
          />
        </div>
      </Section>

      {/* ── شريط الحفظ: نفس شريط الإعدادات العامة — بيبيّن بس مع تغييرات، فوق التبويبات بالموبايل ── */}
      {formState.isDirty && (
        <div
          role="region"
          aria-label={t("barLabel")}
          className="fixed inset-x-0 bottom-16 z-40 flex flex-wrap items-center justify-between gap-3 bg-foreground px-4 py-3 text-background md:start-[232px] md:bottom-0 md:px-6"
        >
          <span>{t("unsaved")}</span>
          <div className="flex gap-2">
            <Button
              type="button"
              size="default"
              variant="ghost"
              className="border border-background text-background hover:bg-white/10 hover:text-background"
              disabled={saving}
              onClick={() => form.reset(toFormValues(data.settings))}
            >
              {t("discard")}
            </Button>
            <Button
              type="submit"
              size="default"
              className="bg-background text-foreground hover:bg-muted"
              disabled={saving}
              aria-busy={saving || undefined}
            >
              {saving && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              {t("save")}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

function StatusBanner({
  ready,
  enabled,
  keySource,
}: {
  ready: boolean;
  enabled: boolean;
  keySource: AiSettingsPageData["key"]["source"];
}) {
  const t = useTranslations("admin.ai.status");
  const state = !enabled
    ? "off"
    : ready
      ? "ready"
      : keySource === "unreadable"
        ? "keyBroken"
        : "incomplete";
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-xl px-3.5 py-3 text-sm leading-relaxed",
        state === "ready" ? "bg-accent text-foreground" : "bg-warning text-warning-foreground",
      )}
    >
      {state === "ready" ? (
        <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <XCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      )}
      <span>{t(state)}</span>
    </div>
  );
}

function SourceHint({
  source,
  envValue,
  noneText,
}: {
  source: AiSource;
  envValue: string | null;
  noneText?: string;
}) {
  const t = useTranslations("admin.ai.source");
  if (source === "panel") return <>{t("panel")}</>;
  if (source === "env")
    return (
      <>
        {t("env")} <bdi dir="ltr">{envValue}</bdi>
      </>
    );
  return <>{noneText ?? t("none")}</>;
}

function ApiKeyCard({ status }: { status: AiSettingsPageData["key"] }) {
  const t = useTranslations("admin.ai.key");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const parsed = aiKeySchema.safeParse({ apiKey: value });
    if (!parsed.success) return setError(t("invalid"));
    startTransition(async () => {
      const result = await setAiKeyAction(parsed.data);
      if (!result.ok) {
        setError(result.code === "INVALID_INPUT" ? t("invalid") : tErrors(result.code));
        return;
      }
      setValue("");
      setOpen(false);
      toast.show(t("saved"));
      router.refresh();
    });
  }

  function clear() {
    startTransition(async () => {
      const result = await clearAiKeyAction();
      setConfirmClear(false);
      if (!result.ok) {
        toast.error(tErrors(result.code));
        return;
      }
      toast.show(t("cleared"));
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-bold">
          <KeyRoundIcon className="size-4 text-primary" aria-hidden="true" />
          {t("title")}
        </span>
        <Badge
          variant={
            status.source === "panel" || status.source === "env"
              ? "success"
              : status.source === "unreadable"
                ? "warning"
                : "outline"
          }
        >
          {t(`badge.${status.source}`)}
        </Badge>
      </div>
      <p className="text-[13px] leading-relaxed text-foreground-soft">
        {status.source === "panel" ? (
          <>
            {t("panelLine", {
              by: status.setByName ?? t("unknownAdmin"),
              at: formatDateTime(new Date(status.setAt)),
            })}{" "}
            <bdi dir="ltr" className="font-mono">
              ••••{status.last4}
            </bdi>
          </>
        ) : status.source === "unreadable" ? (
          t("unreadableLine")
        ) : status.source === "env" ? (
          t("envLine")
        ) : (
          t("noneLine")
        )}
      </p>
      <p className="text-[13px] leading-relaxed text-muted-foreground">{t("writeOnly")}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          {status.source === "none" ? t("set") : t("replace")}
        </Button>
        {(status.source === "panel" || status.source === "unreadable") && (
          <Button type="button" variant="ghost" onClick={() => setConfirmClear(true)}>
            {t("clear")}
          </Button>
        )}
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setValue("");
            setError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
            <DialogDescription>{t("dialogHint")}</DialogDescription>
          </DialogHeader>
          <AdminField id="ai-key" label={t("field")} error={error ?? undefined}>
            <Input
              id="ai-key"
              type="password"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              value={value}
              aria-invalid={!!error || undefined}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  save();
                }
              }}
            />
          </AdminField>
          <DialogFooter>
            <Button
              type="button"
              onClick={save}
              disabled={pending || !value.trim()}
              aria-busy={pending}
            >
              {pending && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
              {t("saveKey")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("clearTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("clearHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={clear} disabled={pending}>
              {t("clearConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ConnectionTest({ dirty }: { dirty: boolean }) {
  const t = useTranslations("admin.ai.test");
  const tErrors = useTranslations("errors");
  const toast = useToast();
  const [result, setResult] = useState<AiTestResult | null>(null);
  const [pending, startTransition] = useTransition();

  function run() {
    setResult(null);
    startTransition(async () => {
      const res = await testAiConnectionAction();
      if (!res.ok) {
        toast.error(tErrors(res.code));
        return;
      }
      setResult(res.data);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={run}
          disabled={pending || dirty}
          aria-busy={pending}
        >
          {pending ? (
            <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
          ) : (
            <PlugZapIcon strokeWidth={1.8} aria-hidden="true" />
          )}
          {pending ? t("running") : t("run")}
        </Button>
        {dirty && <span className="text-[13px] text-muted-foreground">{t("saveFirst")}</span>}
      </div>
      {result && (
        <p
          role="status"
          className={cn(
            "flex items-start gap-1.5 text-[13px] leading-relaxed",
            result.ok ? "text-foreground" : "text-error-foreground",
          )}
        >
          {result.ok ? (
            <>
              <CheckCircle2Icon
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden="true"
              />
              <span>
                {t("ok", { seconds: (result.ms / 1000).toFixed(1) })}{" "}
                <bdi dir="ltr">{result.model}</bdi>
              </span>
            </>
          ) : (
            <>
              <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{t(`fail.${result.reason}`)}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
