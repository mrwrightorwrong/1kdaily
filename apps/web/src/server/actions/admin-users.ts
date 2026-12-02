"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasPermission, requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ["active", "restricted", "suspended", "closed"] as const;

/** Suspended and closed accounts are barred from signing in through Auth. */
const BLOCKING: ReadonlySet<string> = new Set(["suspended", "closed"]);

function fail(message: string): never {
  redirect(`/admin/users?error=${encodeURIComponent(message)}`);
}

export async function setUserStatusAction(formData: FormData): Promise<void> {
  await requireUser();
  if (!(await hasPermission("users:manage"))) {
    fail("You do not have permission to change account status.");
  }

  const userId = String(formData.get("user_id") ?? "");
  const status = String(formData.get("status") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();

  if (!UUID.test(userId)) fail("That account could not be identified.");
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) fail("Unknown account status.");
  if (reason.length < 10) fail("Enter a reason of at least 10 characters.");

  const supabase = await createSupabaseServerClient();
  const { data: profile, error: readError } = await supabase
    .from("user_profiles")
    .select("status")
    .eq("id", userId)
    .maybeSingle();

  if (readError || !profile) fail("That account could not be read.");

  const previous = String((profile as { status: string }).status);
  const admin = createSupabaseAdminClient();

  // Block or restore sign-in first, then record the status in the database.
  // If the database refuses, put the Auth state back so the two never diverge.
  const { error: authError } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: BLOCKING.has(status) ? "876000h" : "none",
  });

  if (authError) {
    fail(`Sign-in could not be updated: ${authError.message}`);
  }

  const { error } = await supabase.rpc("admin_set_user_status", {
    p_user_id: userId,
    p_status: status,
    p_reason: reason,
  });

  if (error) {
    await admin.auth.admin.updateUserById(userId, {
      ban_duration: BLOCKING.has(previous) ? "876000h" : "none",
    });
    fail(error.message);
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin");
  redirect(`/admin/users?done=status_${status}`);
}
