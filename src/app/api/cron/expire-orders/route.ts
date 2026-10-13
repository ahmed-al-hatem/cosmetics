import { NextResponse } from "next/server";
import { serverEnv } from "@/config/env";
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
  return NextResponse.json(result);
}
