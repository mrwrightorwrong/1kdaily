import "server-only";

export type VoiceOtpResult =
  | { readonly ok: true; readonly providerId: string }
  | { readonly ok: false; readonly error: string };

export type VoiceOtpProvider = "smartsms" | "kudisms";

/**
 * KudiSMS is preferred when its token exists because its Voice OTP endpoint
 * does not need a corporate sender ID or template. SmartSMS remains available
 * as a fallback.
 */
export function voiceOtpProvider(): VoiceOtpProvider | null {
  if (process.env.KUDISMS_API_TOKEN) return "kudisms";
  if (process.env.SMARTSMS_API_TOKEN) return "smartsms";
  return null;
}

export function voiceOtpConfigured(): boolean {
  return voiceOtpProvider() !== null;
}

function digits(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * SmartSMS expects a Nigerian local number (`0803...`) in its examples.
 * E.164 numbers are converted; other international numbers are sent as digits.
 */
export function toProviderPhone(phone: string): string {
  const value = digits(phone);
  if (value.startsWith("234") && value.length === 13) return `0${value.slice(3)}`;
  return value;
}

async function sendSmartSms(input: {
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

async function sendKudiSms(input: {
  readonly phone: string;
  readonly code: string;
}): Promise<VoiceOtpResult> {
  const token = process.env.KUDISMS_API_TOKEN ?? "";
  if (!token) return { ok: false, error: "Voice calls are not configured." };

  try {
    const form = new FormData();
    form.set("token", token);
    form.set("recipients", digits(input.phone));
    form.set("otp", input.code);

    const response = await fetch("https://my.kudisms.net/api/voiceotp", {
      method: "POST",
      headers: { Accept: "application/json" },
      body: form,
      signal: AbortSignal.timeout(15000),
    });

    const body = (await response.json().catch(() => null)) as
      | { status?: string; error_code?: string; msg?: string; data?: unknown; cost?: string }
      | null;

    if (!response.ok || body?.status !== "success" || body?.error_code !== "000") {
      return {
        ok: false,
        error: body?.msg?.slice(0, 140) ?? `Voice provider returned ${response.status}.`,
      };
    }

    const first = Array.isArray(body.data) ? String(body.data[0] ?? "") : "";
    const reference = first.includes("|") ? first.split("|").pop() ?? first : first;
    return { ok: true, providerId: reference || String(body.data ?? "kudisms") };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message.slice(0, 140) : "The voice provider could not be reached.",
    };
  }
}

export async function sendVoiceOtp(input: {
  readonly phone: string;
  readonly code: string;
  readonly reference: string;
}): Promise<VoiceOtpResult> {
  const provider = voiceOtpProvider();
  if (provider === "kudisms") return sendKudiSms(input);
  if (provider === "smartsms") return sendSmartSms(input);
  return { ok: false, error: "Voice calls are not configured." };
}
