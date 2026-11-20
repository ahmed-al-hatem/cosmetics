"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircleIcon } from "lucide-react";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import {
  forgotPasswordSchema,
  type ForgotPasswordFormInput,
  type ForgotPasswordInput,
} from "@/features/auth/schemas";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthField } from "./auth-field";

/**
 * طلب رابط تغيير كلمة السر (/api/auth/request-password-reset، 3 / 10 دقايق / IP). نفس الرسالة
 * سواء الإيميل مسجّل أو لأ — ما منكشف مين عنده حساب. الرابط بيرجع لـ `/reset-password`.
 */
export function ForgotPasswordForm() {
  const t = useTranslations("auth.forgot");
  const locale = useLocale();

  const form = useForm<ForgotPasswordFormInput, unknown, ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const { errors, isSubmitting, isSubmitSuccessful } = form.formState;
  const sent = isSubmitSuccessful && !errors.root;

  async function onSubmit(values: ForgotPasswordInput) {
    const { error } = await authClient.requestPasswordReset({
      email: values.email,
      redirectTo: getPathname({ href: "/reset-password", locale }),
    });
    if (error) {
      form.setError("root", {
        message: t(error.status === 429 ? "errors.rateLimited" : "errors.unknown"),
      });
    }
  }

  if (sent) {
    return <Banner tone="success">{t("sent")}</Banner>;
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>}

      <AuthField
        label={t("email")}
        type="email"
        dir="ltr"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.email?.message}
        {...form.register("email")}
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
