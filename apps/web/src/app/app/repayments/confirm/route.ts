import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getCurrentUser } from "@/server/auth/session";
import { verifyTransaction } from "@/server/payments/paystack";

export const runtime = "nodejs";

/**
 * Paystack return URL for a repayment. The webhook is the primary confirmation
 * path; this covers the browser returning first. Verification is server-side
 * and confirmation is idempotent, so either path can arrive twice safely.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.redirect(new URL("/sign-in", url.origin));
  }

  const reference = url.searchParams.get("reference") ?? url.searchParams.get("trxref") ?? "";
  if (!reference) {
    return NextResponse.redirect(new URL("/app/repayments?error=missing_reference", url.origin));
  }

  const supabase = await createSupabaseServerClient();
  const { data: intent } = await supabase
    .from("loan_repayment_intents")
    .select("id, reference, amount_kobo, status")
    .eq("reference", reference)
    .maybeSingle();

  const back = new URL("/app/repayments", url.origin);
  if (!intent) {
    back.searchParams.set("error", "unknown_reference");
    return NextResponse.redirect(back);
  }

  if (intent.status === "confirmed") {
    back.searchParams.set("paid", "1");
    return NextResponse.redirect(back);
  }

  let verified;
  try {
    verified = await verifyTransaction(reference);
  } catch {
    back.searchParams.set("pending", "1");
    return NextResponse.redirect(back);
  }

  if (verified.status !== "success") {
    back.searchParams.set("pending", "1");
    return NextResponse.redirect(back);
  }

  if (
    verified.currency !== "NGN" ||
    verified.amountKobo !== BigInt(intent.amount_kobo)
  ) {
    back.searchParams.set("error", "The amount paid did not match your repayment request.");
    return NextResponse.redirect(back);
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("confirm_repayment", {
    p_intent_id: intent.id,
    p_provider_reference: verified.reference,
    p_paid_kobo: String(verified.amountKobo),
    p_channel: verified.channel,
    p_paid_at: verified.paidAt ?? new Date().toISOString(),
  });

  if (error) {
    console.error("[repayments] callback confirmation failed", error.code ?? "unknown");
    back.searchParams.set("pending", "1");
    return NextResponse.redirect(back);
  }

  back.searchParams.set("paid", "1");
  return NextResponse.redirect(back);
}
