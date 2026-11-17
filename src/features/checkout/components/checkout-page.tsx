import { clientEnv } from "@/config/env";
import type { CheckoutOptions } from "@/features/checkout/server/checkout-page";
import { CheckoutForm } from "./checkout-form";

/**
 * `/checkout` — الهيكل والقوائم (الولايات، طرق الدفع) من السيرفر (●)، والفورم والملخص بالمتصفح
 * (السلة بـ localStorage، والأسعار من priceCartAction).
 */
export function CheckoutPage({ options }: { options: CheckoutOptions }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col px-3 pt-4 pb-6 md:px-4 lg:px-6">
      <CheckoutForm options={options} turnstileSiteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
    </main>
  );
}
