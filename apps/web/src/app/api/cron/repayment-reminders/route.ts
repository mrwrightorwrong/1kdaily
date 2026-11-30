import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily in-app repayment reminders. Idempotent by (instalment, kind, day), so a
 * rerun after a deployment or a retry never duplicates a notification.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await admin.rpc("dispatch_repayment_reminders", { p_today: today });

  if (error) {
    console.error("[cron] repayment reminders failed", error.message);
    return NextResponse.json({ error: "Reminder dispatch failed." }, { status: 500 });
  }

  const notified = Number(data ?? 0);
  if (notified > 0) {
    console.log(`[cron] sent ${notified} repayment reminder(s)`);
  }

  return NextResponse.json({ notified });
}
