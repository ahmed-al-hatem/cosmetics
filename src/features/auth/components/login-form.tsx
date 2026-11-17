"use client";

import { useId } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocale, useTranslations } from "next-intl";
import { LoaderCircleIcon } from "lucide-react";
import { Banner } from "@/components/states/banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signInSchema, type SignInFormInput, type SignInInput } from "@/features/auth/schemas";
import { getPathname } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import { safeNextPath } from "@/utils/safe-redirect";

type LoginError = "invalidCredentials" | "rateLimited" | "banned" | "unknown";

function toLoginError(error: { status?: number; code?: string }): LoginError {
  if (error.status === 429) return "rateLimited";
  if (error.code === "BANNED_USER") return "banned";
  if (error.status === 401 || error.code === "INVALID_EMAIL_OR_PASSWORD") {
    return "invalidCredentials";
  }
  return "unknown";
}

/**
 * الدخول عبر /api/auth/sign-in/email (من المتصفح، فبيمرّ بالـ rate limit: 5 / 10 دقايق / IP).
 * بعد النجاح: `?next=` إذا كان مسار داخلي (`safeNextPath`)، وإلا الرئيسية. تنقّل كامل
 * (مش router) حتى كل الـ Server Components تنقرا من جديد مع الكوكي.
 * `next` بينقرا وقت الإرسال من `location` — بدون `useSearchParams` فالصفحة بتضل ●.
 */
export function LoginForm() {
  const t = useTranslations("auth.login");
  const tv = useTranslations("validation");
  const locale = useLocale();
  const ids = { email: useId(), password: useId() };

  const form = useForm<SignInFormInput, unknown, SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting, isSubmitSuccessful } = form.formState;
  const busy = isSubmitting || (isSubmitSuccessful && !errors.root);

  // رسالة Zod عربية جاهزة، أو مفتاح مخصص من validation.*
  const fieldMessage = (message?: string) =>
    message && tv.has(message as never) ? tv(message as never) : message;

  async function onSubmit(values: SignInInput) {
    const { error } = await authClient.signIn.email(values);
    if (error) {
      form.setError("root", { message: t(`errors.${toLoginError(error)}`) });
      if (error.status !== 429) form.resetField("password", { keepError: false });
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    window.location.assign(safeNextPath(next, getPathname({ href: "/", locale })));
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      {errors.root?.message && <Banner tone="error">{errors.root.message}</Banner>}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.email} className="text-sm font-bold">
          {t("email")}
        </label>
        <Input
          id={ids.email}
          type="email"
          dir="ltr"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${ids.email}-error` : undefined}
          {...form.register("email")}
        />
        {errors.email && (
          <p id={`${ids.email}-error`} className="text-caption text-destructive">
            {fieldMessage(errors.email.message)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.password} className="text-sm font-bold">
          {t("password")}
        </label>
        <Input
          id={ids.password}
          type="password"
          dir="ltr"
          autoComplete="current-password"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? `${ids.password}-error` : undefined}
          {...form.register("password")}
        />
        {errors.password && (
          <p id={`${ids.password}-error`} className="text-caption text-destructive">
            {fieldMessage(errors.password.message)}
          </p>
        )}
      </div>

      <Button type="submit" disabled={busy} aria-busy={busy || undefined} className="mt-2 w-full">
        {busy && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
        {busy ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
