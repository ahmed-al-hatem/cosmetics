import { NextResponse } from "next/server";
import { serverEnv } from "@/config/env";
import { refreshCatalogStock } from "@/features/catalog/server/stock-refresh";
import { expireOverdueOrders } from "@/features/orders/server/expire";

export const dynamic = "force-dynamic";

/**
 * أي مجدول يستدعيه كل 15 دقيقة مع: Authorization: Bearer <CRON_SECRET>
 * (Vercel Cron بيبعت هالـ header تلقائياً، و cron-job.org أو crontab على VPS نفس الشي)
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${serverEnv.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await expireOverdueOrders();
  // الحجوزات اللي انفكّت رجعت متاحة بالمتجر
  if (result.cancelled > 0) refreshCatalogStock();
  return NextResponse.json(result);
}
