import "@/i18n/zod";
import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** نفس حدود Better Auth (`minPasswordLength` / `maxPasswordLength` بـ lib/auth.ts) */
const newPassword = z.string().min(8, { message: "password_too_short" }).max(128);

/** فورم الدخول — كلمة السر ≤ 128. الإيميل بيتنظّف قبل الفحص */
export const signInSchema = z.object({
  email,
  password: z.string().min(1, { message: "required" }).max(128),
});

export type SignInFormInput = z.input<typeof signInSchema>;
export type SignInInput = z.output<typeof signInSchema>;

/** إنشاء حساب زبون (الدور `customer` افتراضياً من Admin plugin) */
export const signUpSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email,
  password: newPassword,
});

export type SignUpFormInput = z.input<typeof signUpSchema>;
export type SignUpInput = z.output<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({ email });

export type ForgotPasswordFormInput = z.input<typeof forgotPasswordSchema>;
export type ForgotPasswordInput = z.output<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "password_mismatch" });

export type ResetPasswordFormInput = z.input<typeof resetPasswordSchema>;
export type ResetPasswordInput = z.output<typeof resetPasswordSchema>;
