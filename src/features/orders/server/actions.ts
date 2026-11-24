"use server";

import { refreshCatalogStock } from "@/features/catalog/server/stock-refresh";
import { after } from "next/server";
import { headers } from "next/headers";
import { clientEnv } from "@/config/env";
import { auth } from "@/lib/auth";
import { checkoutSchema } from "@/features/checkout/schemas";
import { verifyTurnstile } from "@/lib/turnstile";
import { getSettings } from "@/features/settings/server/settings";
import { buildOrderWhatsAppMessage, waLink } from "@/utils/whatsapp";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { OrderErrorCode } from "@/features/orders/errors";
import { createOrder } from "./create-order";
import { notifyLowStock, notifyNewOrder } from "@/features/orders/server/notify";

export type CreateOrderResult = ActionResult<
  { orderNumber: number; trackingToken: string; whatsappUrl: string | null },
  OrderErrorCode | CommonErrorCode
>;

/**
 * الواجهة تستدعي هذا الـ action من صفحة الـ checkout.
 * - النجاح (data): إذا whatsappUrl موجود → window.location.href = whatsappUrl
 *           وإلا → router.push(`/order/${trackingToken}`)
 * - الفشل: errors.<code> من ar.json، و fieldErrors جنب الحقول
 * - OUT_OF_STOCK: details.outOfStock فيها الكمية المتاحة لكل متغير → حدّث السلة واعرض رسالة
 */
export async function createOrderAction(raw: unknown): Promise<CreateOrderResult> {
  const parsed = checkoutSchema.safeParse(raw);
  if (!parsed.success) return toActionResult(parsed.error);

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
      refreshCatalogStock();
      after(async () => {
        await notifyNewOrder(order).catch((e) => console.error("telegram failed", e));
        await notifyLowStock(order.orderNumber, order.lowStock).catch((e) =>
          console.error("telegram low stock failed", e),
        );
      });
    }

    const trackingUrl = `${clientEnv.NEXT_PUBLIC_SITE_URL}/order/${order.trackingToken}`;
    let whatsappUrl: string | null = null;
    if (order.paymentMethod === "whatsapp") {
      const settings = await getSettings();
      whatsappUrl = waLink(
        settings.store_profile.whatsapp,
        buildOrderWhatsAppMessage({ ...order, trackingUrl }),
      );
    }

    return {
      ok: true,
      data: { orderNumber: order.orderNumber, trackingToken: order.trackingToken, whatsappUrl },
    };
  } catch (e) {
    return toActionResult<OrderErrorCode>(e);
  }
}
