"use client";

import { useRef, useState } from "react";
import { LoaderCircleIcon, UploadIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTurnstile } from "@/components/security/turnstile";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import { prepareReceiptFile } from "@/features/payments/compress-image";
import { uploadReceiptAction } from "@/features/payments/server/receipt-actions";
import { useRouter } from "@/i18n/navigation";

type State =
  | { kind: "idle" }
  | { kind: "preparing" }
  | { kind: "uploading" }
  | { kind: "done" }
  | { kind: "error"; message: string; retryFile?: File };

/** أخطاء معناها إن حالة الطلب تغيّرت من ورا الصفحة ← نجيب الحالة الجديدة من السيرفر */
const STALE_CODES = new Set(["RECEIPT_UNDER_REVIEW", "NOT_AWAITING_PAYMENT", "ORDER_NOT_FOUND"]);

/**
 * رفع إشعار الحوالة (S-Order): اختيار الملف ← ضغط الصورة بالمتصفح (≤ 4MB) ← Turnstile ←
 * `uploadReceiptAction`. بعد النجاح الصفحة بتنجاب من جديد وبتصير "قيد المراجعة" (بدون زر استبدال —
 * إشعار واحد قيد المراجعة لكل طلب؛ رفع تاني من تاب تانية بيرجع `RECEIPT_UNDER_REVIEW` بالعربي).
 */
export function ReceiptUpload({
  trackingToken,
  turnstileSiteKey,
  again = false,
}: {
  trackingToken: string;
  turnstileSiteKey: string;
  again?: boolean;
}) {
  const t = useTranslations("order.receipt");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const turnstile = useTurnstile(turnstileSiteKey, locale);
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });

  async function upload(original: File) {
    if (!navigator.onLine) {
      setState({ kind: "error", message: t("offline"), retryFile: original });
      return;
    }

    setState({ kind: "preparing" });
    const prepared = await prepareReceiptFile(original);
    if (!prepared.ok) {
      setState({ kind: "error", message: tErrors(prepared.code) });
      return;
    }

    setState({ kind: "uploading" });
    const turnstileToken = await turnstile.getToken();
    if (!turnstileToken) {
      setState({ kind: "error", message: tErrors("BOT_CHECK_FAILED"), retryFile: original });
      return;
    }

    const body = new FormData();
    body.set("trackingToken", trackingToken);
    body.set("turnstileToken", turnstileToken);
    body.set("file", prepared.file);

    let result: Awaited<ReturnType<typeof uploadReceiptAction>>;
    try {
      result = await uploadReceiptAction(body);
    } catch {
      setState({ kind: "error", message: t("network"), retryFile: original });
      return;
    } finally {
      turnstile.reset();
    }

    if (result.ok) {
      setState({ kind: "done" });
      router.refresh();
      return;
    }
    setState({ kind: "error", message: tErrors(result.code) });
    if (STALE_CODES.has(result.code)) router.refresh();
  }

  const busy = state.kind === "preparing" || state.kind === "uploading";

  if (state.kind === "done") {
    return <Banner tone="success">{t("done")}</Banner>;
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      {state.kind === "error" && (
        <Banner
          tone="error"
          action={
            state.retryFile ? (
              <button
                type="button"
                className="flex min-h-11 cursor-pointer items-center px-2 font-bold underline"
                onClick={() => state.retryFile && void upload(state.retryFile)}
              >
                {t("retry")}
              </button>
            ) : undefined
          }
        >
          {state.message}
        </Banner>
      )}
      <Button type="button" disabled={busy} aria-busy={busy} onClick={() => input.current?.click()}>
        {busy ? (
          <LoaderCircleIcon className="animate-spin" aria-hidden="true" />
        ) : (
          <UploadIcon aria-hidden="true" />
        )}
        {state.kind === "preparing"
          ? t("preparing")
          : state.kind === "uploading"
            ? t("uploading")
            : again
              ? t("uploadAgain")
              : t("upload")}
      </Button>
      <p className="text-caption text-muted-foreground">{t("hint")}</p>
      {turnstile.widget}
    </div>
  );
}
