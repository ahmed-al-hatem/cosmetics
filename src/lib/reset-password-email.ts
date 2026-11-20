import ar from "../../messages/ar.json";
import { type Email, escapeHtml } from "./email";

/** دقايق صلاحية رابط الاسترجاع — نفس `resetPasswordTokenExpiresIn` بـ lib/auth.ts */
export const RESET_LINK_MINUTES = 60;

/**
 * إيميل «تغيير كلمة السر» بالعربي (نصوص `emails.resetPassword` بـ ar.json). خارج request
 * (callback تبع Better Auth) فالنصوص من الملف مباشرة. الاسم من الزبون ← escape بالـ HTML.
 * بدون next-intl هون: lib/auth.ts بينستورد من سكربت الـ seed (برا Next)، و `createTranslator` من
 * "next-intl" بيجيب نسخة React تبعه وبيكسر السكربت.
 */
function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export function buildResetPasswordEmail({
  to,
  name,
  url,
}: {
  to: string;
  name: string;
  url: string;
}): Email {
  const m = ar.emails.resetPassword;
  const store = ar.site.name;
  const lines = {
    greeting: fill(m.greeting, { name }),
    body: fill(m.body, { store, minutes: RESET_LINK_MINUTES }),
    button: m.button,
    ignore: m.ignore,
  };

  const text = [lines.greeting, "", lines.body, url, "", lines.ignore, "", store].join("\n");

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background:#eef3f1;font-family:Tahoma,Arial,sans-serif;color:#181b1f;line-height:1.7">
  <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:24px">
    <p style="margin:0 0 12px">${escapeHtml(lines.greeting)}</p>
    <p style="margin:0 0 20px">${escapeHtml(lines.body)}</p>
    <p style="margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f6b5c;color:#fff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">${escapeHtml(lines.button)}</a></p>
    <p style="margin:0 0 20px;font-size:13px;color:#5f6368">${escapeHtml(lines.ignore)}</p>
    <p style="margin:0;font-size:13px;color:#5f6368" dir="ltr">${escapeHtml(store)}</p>
  </div>
</body>
</html>`;

  return { to, subject: fill(m.subject, { store }), text, html };
}
