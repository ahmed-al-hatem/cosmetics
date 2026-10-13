"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { clientEnv } from "@/config/env";
import { auth } from "@/lib/auth";
import { checkoutSchema } from "@/features/checkout/schemas";
import { verifyTurnstile } from "@/lib/turnstile";
import { getSettings } from "@/features/settings/server/settings";
import { buildOrderWhatsAppMessage, waLink } from "@/utils/whatsapp";
import { createOrder, OrderError, type OrderErrorCode } from "./create-order";
import { notifyNewOrder } from "@/features/orders/server/notify";

export type CreateOrderResult =
  | { ok: true; orderNumber: number; trackingToken: string; whatsappUrl: string | null }
  | {
      ok: false;
      code: OrderErrorCode | "INVALID_INPUT" | "BOT_CHECK_FAILED" | "UNKNOWN";
      details?: unknown;
    };

/**
 * الواجهة تستدعي هذا الـ action من صفحة الـ checkout.
 * - النجاح: إذا whatsappUrl موجود → window.location.href = whatsappUrl
 *           وإلا → router.push(`/order/${trackingToken}`)
 * - OUT_OF_STOCK: details.outOfStock فيها الكمية المتاحة لكل متغير → حدّث السلة واعرض رسالة
 */
export async function createOrderAction(raw: unknown): Promise<CreateOrderResult> {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }

  const h = await headers();
  const clientIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  if (!(await verifyTurnstile(parsed.data.turnstileToken, clientIp))) {
    return { ok: false, code: "BOT_CHECK_FAILED" };
  }

  const session = await auth.api.getSession({ headers: h });

  try {
    const order = await createOrder(parsed.data, {
      userId: session?.user.id ?? null,
      clientIp,
    });

    // إشعار تيليجرام بعد إرسال الرد — فشله ما بيأثر على العميل
    if (!order.duplicate) {
      after(() => notifyNewOrder(order).catch((e) => console.error("telegram failed", e)));
    }

    const trackingUrl = `${clientEnv.NEXT_PUBLIC_SITE_URL}/order/${order.trackingToken}`;
    let whatsappUrl: string | null = null;
    if (order.paymentMethod === "whatsapp") {
      const settings = await getSettings();
      whatsappUrl = waLink(
        settings.store_whatsapp,
        buildOrderWhatsAppMessage({ ...order, trackingUrl }),
      );
    }

    return {
      ok: true,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      whatsappUrl,
    };
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, code: e.code, details: e.details };
    console.error("createOrder failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
