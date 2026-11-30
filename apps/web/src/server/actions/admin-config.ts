"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MoneyError, parseNairaToKobo } from "@1kdaily/core";
import { getPermissions, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

async function assertConfigWrite() {
  await requireUser();
  const permissions = await getPermissions();
  if (!permissions.includes("config:write")) {
    redirect("/admin?error=config_write_required");
  }
}

function naira(value: string): bigint {
  return parseNairaToKobo(value);
}

function integer(value: string, name: string, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${name} must be a whole number between ${min} and ${max}.`);
  }
  return parsed;
}

function tenors(value: string): number[] {
  const list = value
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isInteger(item) && item > 0 && item <= 60);
  if (list.length === 0) throw new Error("Enter at least one valid tenor in months.");
  return Array.from(new Set(list)).sort((a, b) => a - b);
}

export async function updateSavingsProductAction(formData: FormData): Promise<void> {
  await assertConfigWrite();

  const id = String(formData.get("id") ?? "");
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin
    .from("savings_products")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!before) redirect("/admin/products?error=Product%20not%20found");

  try {
    const update = {
      is_active: formData.get("is_active") === "on",
      daily_amount_kobo: naira(String(formData.get("daily_amount") ?? "")).toString(),
      min_daily_kobo: naira(String(formData.get("min_daily") ?? "")).toString(),
      max_daily_kobo: naira(String(formData.get("max_daily") ?? "")).toString(),
      grace_days: integer(String(formData.get("grace_days") ?? ""), "Grace days", 0, 30),
      display_order: integer(String(formData.get("display_order") ?? ""), "Display order", 0, 999),
      durations: tenors(String(formData.get("durations") ?? "")),
    };

    const { error } = await admin.from("savings_products").update(update).eq("id", id);
    if (error) throw new Error(error.message);

    await admin.from("audit_logs").insert({
      actor_id: (await requireUser()).id,
      action: "config.savings_product_updated",
      entity_type: "savings_product",
      entity_id: id,
      before_state: before,
      after_state: update,
      reason: "Admin product configuration change",
    });
  } catch (error) {
    const message = error instanceof MoneyError || error instanceof Error ? error.message : "Invalid values.";
    redirect(`/admin/products?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/admin/products");
  redirect("/admin/products?done=savings_product_updated");
}

export async function updateLoanProductAction(formData: FormData): Promise<void> {
  await assertConfigWrite();

  const id = String(formData.get("id") ?? "");
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin.from("loan_products").select("*").eq("id", id).maybeSingle();
  if (!before) redirect("/admin/products?error=Product%20not%20found");

  try {
    const update = {
      is_active: formData.get("is_active") === "on",
      min_loan_kobo: naira(String(formData.get("min_loan") ?? "")).toString(),
      max_loan_kobo: naira(String(formData.get("max_loan") ?? "")).toString(),
      interest_rate_bps: integer(
        String(formData.get("interest_rate_bps") ?? ""),
        "Interest rate",
        0,
        10000,
      ),
      processing_fee_bps: integer(
        String(formData.get("processing_fee_bps") ?? ""),
        "Processing fee",
        0,
        10000,
      ),
      insurance_fee_bps: integer(
        String(formData.get("insurance_fee_bps") ?? ""),
        "Insurance fee",
        0,
        10000,
      ),
      tenor_months: tenors(String(formData.get("tenors") ?? "")),
      requires_guarantor: formData.get("requires_guarantor") === "on",
      requires_collateral: formData.get("requires_collateral") === "on",
    };

    const { error } = await admin.from("loan_products").update(update).eq("id", id);
    if (error) throw new Error(error.message);

    await admin.from("audit_logs").insert({
      actor_id: (await requireUser()).id,
      action: "config.loan_product_updated",
      entity_type: "loan_product",
      entity_id: id,
      before_state: before,
      after_state: update,
      reason: "Admin product configuration change",
    });
  } catch (error) {
    const message = error instanceof MoneyError || error instanceof Error ? error.message : "Invalid values.";
    redirect(`/admin/products?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/admin/products");
  redirect("/admin/products?done=loan_product_updated");
}
