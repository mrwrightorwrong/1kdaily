"use server";

import { redirect } from "next/navigation";
import { MoneyError, parseNairaToKobo } from "@1kdaily/core";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { requireUser } from "@/server/auth/session";
import { requestOrigin } from "@/server/http";
import { initializeTransaction } from "@/server/payments/paystack";
import type { FormState } from "@/lib/form";

/**
 * Start a repayment: create a server-side intent, then hand off to Paystack.
 * No schedule row, balance or ledger entry changes here — confirmation only
 * happens after a server-side verification of the provider's result.
 */
export async function startRepaymentAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();

  const applicationId = String(formData.get("application_id") ?? "");
  const idempotencyKey = String(formData.get("idempotency_key") ?? "").trim();

  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) {
    return { status: "error", message: "Unknown loan." };
  }
  if (!idempotencyKey || idempotencyKey.length > 100) {
    return { status: "error", message: "Reload the page and try again." };
  }

  let amountKobo: bigint;
  try {
    amountKobo = parseNairaToKobo(String(formData.get("amount") ?? ""));
  } catch (error) {
    return {
      status: "error",
      message: error instanceof MoneyError ? error.message : "Enter a valid amount.",
      fieldErrors: { amount: "Enter a valid amount" },
    };
  }

  if (amountKobo <= 0n) {
    return { status: "error", message: "Enter an amount greater than zero." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("initiate_repayment", {
    p_application_id: applicationId,
    p_amount_kobo: amountKobo.toString(),
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return { status: "error", message: error.message };
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { intent_id: string; reference: string }
    | undefined;

  if (!row?.reference || !row?.intent_id) {
    return { status: "error", message: "We could not start that payment. Try again." };
  }

  const origin = await requestOrigin();

  let authorizationUrl: string;
  try {
    const initialized = await initializeTransaction({
      email: user.email ?? "",
      amountKobo,
      reference: row.reference,
      callbackUrl: `${origin}/app/repayments/confirm`,
      metadata: { application_id: applicationId, intent_id: row.intent_id, kind: "repayment" },
    });
    authorizationUrl = initialized.authorizationUrl;
  } catch (initError) {
    console.error(
      "[repayments] initialize failed",
      initError instanceof Error ? initError.message.slice(0, 120) : "unknown",
    );
    const admin = createSupabaseAdminClient();
    await admin.rpc("fail_repayment", {
      p_intent_id: row.intent_id,
      p_failure_code: "initialize_failed",
    });
    return {
      status: "error",
      message: "The payment provider is unavailable right now. Try again in a moment.",
    };
  }

  redirect(authorizationUrl);
}
