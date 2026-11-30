import "server-only";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { emailConfigured, sendEmail } from "@/server/email/send";
import { sendSms, smsConfigured } from "@/server/messaging/sms";

type Notification = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  created_at: string;
};

type Preference = {
  user_id: string;
  category: string;
  channel: string;
  enabled: boolean;
};

type Profile = { id: string; email: string; phone: string | null };

function categoryOf(kind: string): "security" | "transaction" | "reminder" | "marketing" {
  if (kind.startsWith("security") || kind.includes("alert")) return "security";
  if (kind.startsWith("repayment.due") || kind === "repayment.overdue" || kind.startsWith("savings.reminder")) {
    return "reminder";
  }
  if (kind.startsWith("marketing")) return "marketing";
  return "transaction";
}

/**
 * Turns recorded notifications into channel deliveries. In-app is already
 * written by the trigger; this only handles email and SMS, and records every
 * attempt (including skips) so the UI never claims a delivery that did not occur.
 */
export async function dispatchNotificationDeliveries(p_limit = 100): Promise<{
  considered: number;
  emailed: number;
  queuedSms: number;
  skipped: number;
}> {
  const admin = createSupabaseAdminClient();
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();

  const [{ data: notificationData }, { data: deliveryData }, { data: preferenceData }, { data: profileData }] =
    await Promise.all([
      admin
        .from("notifications")
        .select("id, user_id, kind, title, body, href, created_at")
        .is("read_at", null)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(p_limit),
      admin.from("notification_deliveries").select("notification_id, channel"),
      admin.from("notification_preferences").select("user_id, category, channel, enabled").limit(20000),
      admin.from("user_profiles").select("id, email, phone").limit(20000),
    ]);

  const notifications = (notificationData ?? []) as unknown as Notification[];
  const delivered = new Set(
    ((deliveryData ?? []) as Array<{ notification_id: string; channel: string }>).map(
      (row) => `${row.notification_id}:${row.channel}`,
    ),
  );
  const preferences = (preferenceData ?? []) as Preference[];
  const profiles = (profileData ?? []) as Profile[];

  const preferenceMap = new Map(
    preferences.map((row) => [`${row.user_id}:${row.category}:${row.channel}`, row.enabled] as const),
  );
  const profileMap = new Map(profiles.map((row) => [row.id, row] as const));

  let emailed = 0;
  let queuedSms = 0;
  let skipped = 0;

  for (const notification of notifications) {
    const category = categoryOf(notification.kind);
    const profile = profileMap.get(notification.user_id);
    const bodyText = [notification.title, notification.body].filter(Boolean).join(" — ");

    for (const channel of ["email", "sms"] as const) {
      const key = `${notification.id}:${channel}`;
      if (delivered.has(key)) continue;

      const allowed =
        preferenceMap.get(`${notification.user_id}:${category}:${channel}`) ??
        (category === "marketing" ? false : channel === "email");
      const { error: claimError } = await admin
        .from("notification_deliveries")
        .insert({ notification_id: notification.id, channel, status: "queued" });

      if (claimError) continue; // another worker claimed it first
      delivered.add(key);

      if (!allowed) {
        await admin
          .from("notification_deliveries")
          .update({ status: "skipped", detail: "disabled by preference" })
          .eq("notification_id", notification.id)
          .eq("channel", channel);
        skipped += 1;
        continue;
      }

      if (channel === "email") {
        if (!emailConfigured() || !profile?.email) {
          await admin
            .from("notification_deliveries")
            .update({ status: "skipped", detail: "email unavailable" })
            .eq("notification_id", notification.id)
            .eq("channel", channel);
          skipped += 1;
          continue;
        }

        const result = await sendEmail({
          to: profile.email,
          subject: notification.title,
          text: `${bodyText}\n\n1kDaily — Save Daily, Build Capacity`,
        });

        await admin
          .from("notification_deliveries")
          .update({ status: result.ok ? "sent" : "failed", detail: result.ok ? null : result.error })
          .eq("notification_id", notification.id)
          .eq("channel", channel);

        if (result.ok) emailed += 1;
        else skipped += 1;
        continue;
      }

      if (!profile?.phone) {
        await admin
          .from("notification_deliveries")
          .update({ status: "skipped", detail: "no phone number" })
          .eq("notification_id", notification.id)
          .eq("channel", channel);
        skipped += 1;
        continue;
      }

      const templateKey =
        category === "security"
          ? "security.alert"
          : notification.kind.startsWith("repayment.due") || notification.kind === "repayment.overdue"
            ? "repayment.due"
            : notification.kind.startsWith("repayment.confirmed")
              ? "repayment.confirmed"
              : notification.kind.startsWith("guarantor")
                ? "guarantor.request"
                : notification.kind.startsWith("savings")
                  ? "contribution.confirmed"
                  : "repayment.confirmed";

      const { data: template } = await admin
        .from("sms_templates")
        .select("key, body")
        .eq("key", templateKey)
        .eq("is_active", true)
        .maybeSingle();

      const body = template?.body ?? bodyText;
      const { data: message, error: insertError } = await admin
        .from("sms_messages")
        .insert({ user_id: notification.user_id, phone: profile.phone, template_key: template?.key ?? "repayment.confirmed", body })
        .select("id")
        .maybeSingle();

      if (insertError || !message) {
        await admin
          .from("notification_deliveries")
          .update({ status: "failed", detail: "could not queue SMS" })
          .eq("notification_id", notification.id)
          .eq("channel", channel);
        skipped += 1;
        continue;
      }

      await admin
        .from("notification_deliveries")
        .update({ status: "queued", detail: `sms:${message.id}` })
        .eq("notification_id", notification.id)
        .eq("channel", channel);

      queuedSms += 1;

      if (smsConfigured()) {
        const result = await sendSms({ phone: profile.phone, body });
        await admin.from("sms_attempts").insert({
          message_id: message.id,
          provider: process.env.SMS_PROVIDER ?? "unknown",
          status: result.ok ? "sent" : "failed",
          error: result.ok ? null : result.error,
        });
        await admin
          .from("sms_messages")
          .update({
            status: result.ok ? "sent" : "failed",
            provider: process.env.SMS_PROVIDER ?? "unknown",
            provider_id: result.ok ? result.providerId : null,
            last_error: result.ok ? null : result.error,
            attempts: 1,
            sent_at: result.ok ? new Date().toISOString() : null,
          })
          .eq("id", message.id);
      }
    }
  }

  return { considered: notifications.length, emailed, queuedSms, skipped };
}
