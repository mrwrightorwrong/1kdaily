"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";

async function requireApprover(): Promise<void> {
  await requireUser();
  const permissions = await getPermissions();
  if (!permissions.includes("withdrawals:approve")) {
    redirect("/admin?error=withdrawals_approve_required");
  }
}

export async function decideWithdrawalAction(formData: FormData): Promise<void> {
  await requireApprover();

  const id = String(formData.get("withdrawal_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("decide_withdrawal", {
    p_withdrawal_id: id,
    p_decision: decision,
    p_reason: reason,
  });

  revalidatePath("/admin/withdrawals");
  revalidatePath("/app/withdrawals");
  if (error) redirect(`/admin/withdrawals?error=${encodeURIComponent(error.message)}`);
  redirect(`/admin/withdrawals?done=withdrawal_${decision}`);
}

export async function markWithdrawalPaidAction(formData: FormData): Promise<void> {
  await requireApprover();

  const id = String(formData.get("withdrawal_id") ?? "");
  const reference = String(formData.get("provider_reference") ?? "").trim();

  if (reference.length < 3) {
    redirect(`/admin/withdrawals?error=${encodeURIComponent("Enter the payout reference.")}`);
  }

  // Payout posting is service-role only; the permission was checked above.
  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("mark_withdrawal_paid", {
    p_withdrawal_id: id,
    p_provider_reference: reference,
  });

  revalidatePath("/admin/withdrawals");
  revalidatePath("/app/withdrawals");
  if (error) redirect(`/admin/withdrawals?error=${encodeURIComponent(error.message)}`);
  redirect("/admin/withdrawals?done=withdrawal_paid");
}
