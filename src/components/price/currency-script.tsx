import type { Currency } from "@/config/site";
import { currencyScript } from "@/utils/currency";

/**
 * سكربت inline أول المتجر (قبل الهيدر): بيطبّق عملة الزائر قبل أول رسم، بدون وميض — الشرح
 * بـ `@/utils/currency`. Server component (React بيحذّر من `<script>` بمكون client).
 * React 19 بيتجاهل عناصر زيادة بـ `<head>`، فالـ `<style>` اللي بيضيفه ما بيعمل hydration mismatch.
 * CSP: `script-src 'unsafe-inline'` موجودة أصلاً (`config/csp.ts`).
 */
export function CurrencyScript({ defaultOther }: { defaultOther: Currency }) {
  return <script dangerouslySetInnerHTML={{ __html: currencyScript(defaultOther) }} />;
}
