"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircleIcon } from "lucide-react";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import { signUpSchema, type SignUpFormInput, type SignUpInput } from "@/features/auth/schemas";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/utils/safe-redirect";
import { AuthField } from "./auth-field";

type RegisterError = "emailTaken" | "rateLimited" | "unknown";

function toRegisterError(error: { status?: number; code?: string }): RegisterError {
  if (error.status === 429) return "rateLimited";
  if (error.code?.startsWith("USER_ALREADY_EXISTS")) return "emailTaken";
  return "unknown";
}

/**
 * إنشاء حساب عبر /api/auth/sign-up/email من المتصفح (الـ rate limit: 5 / 10 دقايق / IP).
 * Better Auth بيدخّل الزبون مباشرة بعد التسجيل ← `?next=` (داخلي بس) أو `/account`، بتنقّل كامل.
 */
export function RegisterForm() {
  const t = useTranslations("auth.register");
  const locale = useLocale();

  const form = useForm<SignUpFormInput, unknown, SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const { errors, isSubmitting, isSubmitSuccessful } = form.formState;
  const busy = isSubmitting || (isSubmitSuccessful && !errors.root);

  async function onSubmit(values: SignUpInput) {
    const { error } = await authClient.signUp.email(values);
    if (error) {
      form.setError("root", { message: t(`errors.${toRegisterError(error)}`) });
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(safeNextPath(next, getPathname({ href: "/account", locale })));
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>}

      <AuthField
        label={t("name")}
        autoComplete="name"
        error={errors.name?.message}
        {...form.register("name")}
      />
      <AuthField
        label={t("email")}
        hint={t("emailHint")}
        type="email"
        dir="ltr"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        error={errors.email?.message}
        {...form.register("email")}
      />
      <AuthField
        label={t("password")}
        hint={t("passwordHint")}
        type="password"
        dir="ltr"
        autoComplete="new-password"
        error={errors.password?.message}
        {...form.register("password")}
      />

      <Button type="submit" disabled={busy} aria-busy={busy || undefined} className="mt-2 w-full">
        {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        {busy ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
