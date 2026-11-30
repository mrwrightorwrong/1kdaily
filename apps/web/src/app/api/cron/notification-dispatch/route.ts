import { NextResponse } from "next/server";
import { dispatchNotificationDeliveries } from "@/server/messaging/dispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Channel delivery for unread notifications, respecting user preferences. */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await dispatchNotificationDeliveries(100);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[cron] notification dispatch failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Dispatch failed." }, { status: 500 });
  }
}
