import { NextResponse } from "next/server";
import { serverEnv } from "@/config/env";
import { fillMissingVariants } from "@/features/catalog/server/variant-fill";

export const dynamic = "force-dynamic";
/** الحد الأقصى على Vercel (Hobby و Pro مع Fluid). الـ cron بيوقف لحاله بعد 240 ثانية */
export const maxDuration = 300;

/**
 * النسخ الناقصة للصور (issue #5). مرة باليوم مع: Authorization: Bearer <CRON_SECRET>
 * (Vercel Cron من `vercel.json`، أو crontab / cron-job.org على VPS).
 * Backfill: Run من لوحة Vercel لحد ما يرجّع `remaining: false`.
 * `?dryRun=1` ← بيعدّ الناقص بدون ما يكتب شي.
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${serverEnv.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  try {
    const summary = await fillMissingVariants({ dryRun });
    console.log("image variants cron", summary);
    return NextResponse.json(summary);
  } catch (err) {
    // ما قدر يبلّش (الداتابيز أو قائمة الـ bucket) ← أحمر بسجل الـ cron
    console.error("image variants cron failed", err);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
