"use server";

import { createHmac, randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/session";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { createSupabaseServerClient } from "@/server/supabase/server";
import { sendSms, smsConfigured } from "@/server/messaging/sms";
import { sendVoiceOtp, voiceOtpConfigured, voiceOtpProvider } from "@/server/messaging/voice-otp";
import type { FormState } from "@/lib/form";

const PHONE = /^\+[1-9][0-9]{7,14}$/;

function normalizePhone(raw: string): string {
  let value = raw.trim().replace(/[\s()-]/g, "");
  if (/^0\d{10}$/.test(value)) value = `+234${value.slice(1)}`;
  else if (/^[1-9]\d{9,14}$/.test(value)) value = `+${value}`;
  return value;
}

function hashCode(code: string): string | null {
  const pepper = process.env.PHONE_HASH_PEPPER ?? process.env.KYC_HASH_PEPPER ?? "";
  if (!pepper) return null;
  return createHmac("sha256", pepper).update(code).digest("hex");
}

export async function requestPhoneCodeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const channel = formData.get("channel") === "voice" ? "voice" : "sms";
  if (!PHONE.test(phone)) {
    return {
      status: "error",
      message: "Enter a phone number in international format, e.g. +234 803 000 0000.",
      fieldErrors: { phone: "Enter a valid phone number" },
    };
  }
  if (channel === "voice" && !voiceOtpConfigured()) {
    return { status: "error", message: "Voice calls are not configured for this environment." };
  }
  if (channel === "sms" && !smsConfigured()) {
    return { status: "error", message: "SMS delivery is not configured for this environment." };
  }

  const code = randomInt(100_000, 1_000_000).toString();
  const codeHash = hashCode(code);
  if (!codeHash) {
    return { status: "error", message: "Phone verification is not configured on the server." };
  }

  const vendor = channel === "voice" ? (voiceOtpProvider() ?? "smartsms") : "termii";

  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("create_phone_verification", {
    p_phone: phone,
    p_code_hash: codeHash,
    p_vendor: vendor,
    p_channel: channel,
  });

  if (error) return { status: "error", message: error.message };

  const delivery =
    channel === "voice"
      ? await sendVoiceOtp({ phone, code, reference: String(id) })
      : await sendSms({
          phone,
          body: `1kDaily: your verification code is ${code}. It expires in 10 minutes. Never share it.`,
        });

  if (!delivery.ok) {
    // Never leave a usable code behind when the message or call did not go out.
    const admin = createSupabaseAdminClient();
    await admin
      .from("phone_verification_codes")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", String(id));
    return {
      status: "error",
      message:
        channel === "voice"
          ? `The call could not be placed (${delivery.error}). Try the SMS option instead.`
          : `The SMS could not be sent (${delivery.error}). Check the number and try again.`,
    };
  }

  return {
    status: "success",
    message:
      channel === "voice"
        ? `Calling ${phone} now. Answer and enter the six-digit code you hear. It may take a few seconds to ring.`
        : `Code sent to ${phone}. It expires in 10 minutes.`,
  };
}

export async function confirmPhoneCodeAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const code = String(formData.get("code") ?? "").trim();

  if (!PHONE.test(phone)) {
    return { status: "error", message: "Start again with a valid phone number." };
  }
  if (!/^\d{6}$/.test(code)) {
    return {
      status: "error",
      message: "Enter the six-digit code.",
      fieldErrors: { code: "Enter the six-digit code" },
    };
  }

  const codeHash = hashCode(code);
  if (!codeHash) {
    return { status: "error", message: "Phone verification is not configured on the server." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("confirm_phone_verification", {
    p_phone: phone,
    p_code_hash: codeHash,
  });

  if (error) return { status: "error", message: error.message };

  switch (String(data)) {
    case "verified":
      revalidatePath("/app/profile");
      return { status: "success", message: "Phone verified." };
    case "invalid":
      return {
        status: "error",
        message: "That code is not correct.",
        fieldErrors: { code: "Incorrect code" },
      };
    case "expired":
      return { status: "error", message: "That code has expired. Request a new one." };
    case "locked":
      return { status: "error", message: "Too many attempts. Request a new code." };
    default:
      return { status: "error", message: "No pending code for this number. Request a new one." };
  }
}
