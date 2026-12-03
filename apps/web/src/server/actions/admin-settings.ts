"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MoneyError, parseNairaToKobo } from "@1kdaily/core";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseServerClient } from "@/server/supabase/server";

function fail(message: string): never {
  redirect(`/admin/settings?error=${encodeURIComponent(message)}`);
}

function numberIn(value: string, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be between ${min} and ${max}.`);
  }
  return Math.round(parsed * 100) / 100;
}

function kobo(value: string, name: string, min: number): number {
  const parsed = Number(parseNairaToKobo(value));
  if (!Number.isFinite(parsed) || parsed < min) {
    throw new Error(`${name} must be at least ${min / 100} naira.`);
  }
  return parsed;
}

export async function publishEligibilityPolicyAction(formData: FormData): Promise<void> {
  await requireUser();
  const permissions = await getPermissions();
  if (!permissions.includes("config:write")) {
    fail("You do not have permission to publish policy changes.");
  }

  const version = String(formData.get("version") ?? "").trim().toLowerCase();
  const reason = String(formData.get("reason") ?? "").trim();

  if (!/^\d{4}-\d{2}(-[a-z0-9]{1,12})?$/.test(version)) {
    fail("Use a version such as 2026-12 or 2026-12-a.");
  }
  if (reason.length < 10) fail("Enter a reason of at least 10 characters.");

  try {
    const minSavingsKobo = kobo(String(formData.get("min_savings") ?? ""), "Minimum savings", 0);
    const maxLoanKobo = kobo(String(formData.get("max_loan") ?? ""), "Maximum loan", 10000);

    if (minSavingsKobo > maxLoanKobo) {
      fail("Minimum savings cannot exceed the maximum loan.");
    }

    const config = {
      maxMultiplier: numberIn(String(formData.get("max_multiplier") ?? ""), "Savings multiplier", 1, 10),
      minSavingsKobo,
      minTenureDays: numberIn(String(formData.get("min_tenure_days") ?? ""), "Minimum tenure", 1, 365),
      minConsistencyPercent: numberIn(
        String(formData.get("min_consistency_percent") ?? ""),
        "Consistency",
        0,
        100,
      ),
      maxDtiPercent: numberIn(String(formData.get("max_dti_percent") ?? ""), "Maximum DTI", 1, 100),
      maxTenorMonths: numberIn(String(formData.get("max_tenor_months") ?? ""), "Maximum tenor", 1, 60),
      maxLoanKobo,
    };

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("admin_publish_eligibility_policy", {
      p_version: version,
      p_config: config,
      p_reason: reason,
    });

    if (error) fail(error.message);
  } catch (error) {
    const message =
      error instanceof MoneyError || error instanceof Error ? error.message : "Check the policy values.";
    fail(message);
  }

  revalidatePath("/admin/settings");
  revalidatePath("/app/eligibility");
  redirect("/admin/settings?done=policy_published");
}
