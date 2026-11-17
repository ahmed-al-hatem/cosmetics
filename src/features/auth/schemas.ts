import "@/i18n/zod";
import { z } from "zod";

/** فورم الدخول — نفس حدود Better Auth (كلمة السر ≤ 128). الإيميل بيتنظّف قبل الفحص */
export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1, { message: "required" }).max(128),
});

export type SignInFormInput = z.input<typeof signInSchema>;
export type SignInInput = z.output<typeof signInSchema>;
