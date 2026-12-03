import "server-only";

export type VoiceOtpResult =
  | { readonly ok: true; readonly providerId: string }
  | { readonly ok: false; readonly error: string };

/**
 * SmartSMS Solutions Voice OTP. The customer receives an automated call that
 * reads the code aloud; this is the fallback when SMS is filtered by DND.
 *
 * A successful response only means the call was queued. The caller must not
 * claim the customer answered or that the number is verified until the correct
 * code is entered.
 */
export function voiceOtpConfigured(): boolean {
  return Boolean(process.env.SMARTSMS_API_TOKEN);
}

/**
 * SmartSMS expects a Nigerian local number (`0803...`) in its examples.
 * E.164 numbers are converted; other international numbers are sent as digits.
 */
export function toProviderPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length === 13) return `0${digits.slice(3)}`;
  return digits;
}

export async function sendVoiceOtp(input: {
  readonly phone: string;
  readonly code: string;
  readonly reference: string;
}): Promise<VoiceOtpResult> {
  const token = process.env.SMARTSMS_API_TOKEN ?? "";
  if (!token) return { ok: false, error: "Voice calls are not configured." };

  try {
    const form = new FormData();
    form.set("token", token);
    form.set("phone", toProviderPhone(input.phone));
    form.set("otp", input.code);
    form.set("ref_id", input.reference);
    if (process.env.SMARTSMS_VOICE_CALLER_ID) {
      form.set("caller_id", process.env.SMARTSMS_VOICE_CALLER_ID);
    }

    const response = await fetch(
      "https://app.smartsmssolutions.com/io/api/client/v1/voiceotp/send/",
      {
        method: "POST",
        headers: { Accept: "application/json" },
        body: form,
        signal: AbortSignal.timeout(15000),
      },
    );

    const body = (await response.json().catch(() => null)) as
      | { success?: boolean; status?: string; comment?: string; message?: string; log_id?: string }
      | null;

    const accepted = body?.success === true || body?.status === "success";
    if (!response.ok || !accepted || !body?.log_id) {
      return {
        ok: false,
        error:
          body?.comment?.slice(0, 140) ??
          body?.message?.slice(0, 140) ??
          `Voice provider returned ${response.status}.`,
      };
    }

    return { ok: true, providerId: body.log_id };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message.slice(0, 140) : "The voice provider could not be reached.",
    };
  }
}
