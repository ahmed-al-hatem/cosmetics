import "server-only";
import { serverEnv } from "@/config/env";

export type Email = { to: string; subject: string; text: string; html: string };

/** Resend مضبوط (المفتاح + المرسل)؟ — بدونهم ما في إيميلات */
export function isEmailConfigured(): boolean {
  return Boolean(serverEnv.RESEND_API_KEY && serverEnv.EMAIL_FROM);
}

/**
 * إيميل عبر Resend REST API (fetch مباشر، بدون مكتبة — متل تيليجرام).
 * غير مضبوط ← تحذير بالسيرفر وما بينبعت شي (بدون محتوى الإيميل: فيه روابط سرّية).
 */
export async function sendEmail(email: Email): Promise<void> {
  const apiKey = serverEnv.RESEND_API_KEY;
  const from = serverEnv.EMAIL_FROM;
  if (!apiKey || !from) {
    console.warn("email not sent: RESEND_API_KEY / EMAIL_FROM are not set");
    return;
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  // نص الرد من Resend (رسالة الخطأ) — ما فيه المفتاح ولا محتوى الإيميل
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);
}
