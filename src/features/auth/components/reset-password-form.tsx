"use client";

import { useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { LoaderCircleIcon } from "lucide-react";
import { Banner } from "@/components/states/banner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  resetPasswordSchema,
  type ResetPasswordFormInput,
  type ResetPasswordInput,
} from "@/features/auth/schemas";
import { Link } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthField } from "./auth-field";

const subscribeNever = () => () => {};

/** `?token=` من رابط الإيميل (Better Auth بيحطه بعد ما يتحقق)، أو "" إذا `?error=` أو ناقص */
function readToken() {
  const params = new URLSearchParams(window.location.search);
  return params.get("error") ? "" : (params.get("token") ?? "");
}

/**
 * كلمة سر جديدة (/api/auth/reset-password). التوكن من الرابط بالمتصفح — الصفحة بتضل ●.
 * رابط منتهي أو مستخدم ← رسالة + «اطلب رابطاً جديداً». بعد النجاح كل الجلسات بتنمسح
 * (`revokeSessionsOnPasswordReset`) ← الزبون بيسجّل دخول من جديد.
 */
export function ResetPasswordForm() {
  const t = useTranslations("auth.reset");
  // السيرفر وأول render ← null (skeleton)، بعدها من الرابط
  const token = useSyncExternalStore(subscribeNever, readToken, () => null);
  const [state, setState] = useState<"form" | "invalid" | "done">("form");

  const form = useForm<ResetPasswordFormInput, unknown, ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: ResetPasswordInput) {
    if (!token) return;
    const { error } = await authClient.resetPassword({ newPassword: values.password, token });
    if (!error) {
      setState("done");
      return;
    }
    if (error.code === "INVALID_TOKEN") {
      setState("invalid");
      return;
    }
    form.setError("root", {
      message: t(error.status === 429 ? "errors.rateLimited" : "errors.unknown"),
    });
  }

  if (token === null) return <Skeleton className="h-56 w-full" />;

  if (state === "done") {
    return (
      <div className="flex flex-col gap-4">
        <Banner tone="success">{t("done")}</Banner>
        <Link href="/login" className={buttonVariants()}>
          {t("login")}
        </Link>
      </div>
    );
  }

  if (!token || state === "invalid") {
    return (
      <div className="flex flex-col gap-4">
        <Banner tone="error">{t("invalidLink")}</Banner>
        <Link href="/forgot-password" className={buttonVariants()}>
          {t("requestNew")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>}

      <AuthField
        label={t("password")}
        hint={t("passwordHint")}
        type="password"
        dir="ltr"
        autoComplete="new-password"
        error={errors.password?.message}
        {...form.register("password")}
      />
      <AuthField
        label={t("confirm")}
        type="password"
        dir="ltr"
        autoComplete="new-password"
        error={errors.confirm?.message}
        {...form.register("confirm")}
      />

      <Button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting || undefined}
        className="mt-2 w-full"
      >
        {isSubmitting && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        {isSubmitting ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
