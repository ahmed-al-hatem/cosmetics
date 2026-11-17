import type { Currency } from "@/config/site";

/**
 * عملة العرض (₺ / $) — نقي (السيرفر، الكلاينت، و `proxy.ts`).
 *
 * الصفحات العامة ● (ISR)، فالسيرفر ما بيعرف اختيار الزائر: الـ HTML فيه السعرين، كل واحد
 * بـ `data-currency-only` (`<CurrencyOnly>`)، و CSS بيخبّي واحد. الافتراضي (globals.css) = ₺.
 * سكربت inline أول المتجر (`<CurrencyScript>`) بيقرا الكوكي قبل الرسم وبيضيف `<style>` يقلب
 * الإظهار لـ $ — بدون وميض وبدون ما الصفحة تصير ƒ. الدفع دايماً بالليرة؛ $ للعرض بس.
 *
 * الافتراضي إذا ما في اختيار: `proxy.ts` بيحفظ بلد الزائر بكوكي (`COUNTRY_COOKIE`) من هيدر
 * الـ CDN، وتركيا (أو بلد مجهول) ← ₺، غير هيك ← `settings.currency.defaultOther`.
 */

export const CURRENCY_COOKIE = "currency";
export const COUNTRY_COOKIE = "country";
/** سنة — اختيار الزائر وبلده */
export const CURRENCY_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const CURRENCY_STYLE_ID = "currency-style";

/** CSS اللي بيقلب الإظهار لـ $ — specificity أعلى من القاعدة الأساسية بـ globals.css */
export const USD_CSS =
  'html [data-currency-only="TRY"]{display:none}html [data-currency-only="USD"]{display:contents}';

/** بلد الزائر من هيدرات الـ CDN (Vercel، أو Cloudflare قدام VPS). null = مجهول */
export function countryFromHeaders(headers: Headers): string | null {
  const value = (headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry"))?.toUpperCase();
  // Cloudflare: XX = مجهول، T1 = Tor
  return value && /^[A-Z]{2}$/.test(value) && value !== "XX" ? value : null;
}

export function parseCurrency(value: string | null | undefined): Currency | null {
  return value === "TRY" || value === "USD" ? value : null;
}

/** اختيار الزائر أولاً، وإلا حسب البلد: تركيا أو مجهول ← ₺ */
export function resolveCurrency(
  chosen: string | null | undefined,
  country: string | null | undefined,
  defaultOther: Currency,
): Currency {
  const own = parseCurrency(chosen);
  if (own) return own;
  return !country || country === "TR" ? "TRY" : defaultOther;
}

/** قيمة كوكي من `document.cookie` (أو أي نص بنفس الشكل) */
export function readCookie(cookieString: string, name: string): string | null {
  for (const part of cookieString.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/**
 * نص السكربت الـ inline (أول المتجر، قبل الهيدر). نسخة مكتفية بذاتها من `readCookie` +
 * `resolveCurrency` لأنه بيشتغل قبل الـ JS bundle — `currency.test.ts` بيقارن النتيجتين.
 */
export function currencyScript(defaultOther: Currency): string {
  return `(function(){try{var c=document.cookie,g=function(n){var m=c.match(new RegExp("(?:^|; )"+n+"=([^;]*)"));return m?decodeURIComponent(m[1]):null},v=g(${JSON.stringify(CURRENCY_COOKIE)}),k=g(${JSON.stringify(COUNTRY_COOKIE)}),r=v==="TRY"||v==="USD"?v:(!k||k==="TR"?"TRY":${JSON.stringify(defaultOther)});if(r==="USD"&&!document.getElementById(${JSON.stringify(CURRENCY_STYLE_ID)})){var s=document.createElement("style");s.id=${JSON.stringify(CURRENCY_STYLE_ID)};s.textContent=${JSON.stringify(USD_CSS)};document.head.appendChild(s)}}catch(e){}})();`;
}
