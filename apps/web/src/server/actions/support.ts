"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { getPermissions, requireUser } from "@/server/auth/session";
import type { FormState } from "@/lib/form";

const CATEGORIES = ["security", "transaction", "reminder", "marketing"] as const;
const CHANNELS = ["in_app", "email", "sms"] as const;

export async function saveNotificationPreferencesAction(formData: FormData): Promise<void> {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const reminderTime = String(formData.get("reminder_time") ?? "08:00").slice(0, 5);

  for (const category of CATEGORIES) {
    for (const channel of CHANNELS) {
      if (category === "security" && channel === "in_app") continue; // cannot be muted
      const key = `pref_${category}_${channel}`;
      const enabled = formData.get(key) === "on";
      const { error } = await supabase.rpc("set_notification_preference", {
        p_category: category,
        p_channel: channel,
        p_enabled: enabled,
        p_reminder_time: category === "reminder" && channel === "in_app" ? reminderTime : null,
      });
      if (error) {
        redirect(`/app/notifications?error=${encodeURIComponent(error.message)}`);
      }
    }
  }

  revalidatePath("/app/notifications");
  redirect("/app/notifications?saved=1");
}

export async function createSupportTicketAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();
  const supabase = await createSupabaseServerClient();

  const category = String(formData.get("category") ?? "");
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();

  const { data, error } = await supabase.rpc("create_support_ticket", {
    p_category: category,
    p_subject: subject,
    p_body: body,
  });

  if (error) return { status: "error", message: error.message };
  revalidatePath("/app/support");
  return {
    status: "success",
    message: `Ticket ${String(data)} opened. We will reply in this page and by your chosen channels.`,
  };
}

export async function replySupportTicketAction(formData: FormData): Promise<void> {
  await requireUser();
  const permissions = await getPermissions();
  if (!permissions.includes("users:read")) {
    redirect("/admin?error=users_read_required");
  }

  const ticketId = String(formData.get("ticket_id") ?? "");
  const reply = String(formData.get("reply") ?? "").trim();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reply_support_ticket", {
    p_ticket_id: ticketId,
    p_reply: reply,
  });

  revalidatePath("/admin/support");
  revalidatePath("/app/support");
  if (error) redirect(`/admin/support?error=${encodeURIComponent(error.message)}`);
  redirect("/admin/support?done=reply_sent");
}
