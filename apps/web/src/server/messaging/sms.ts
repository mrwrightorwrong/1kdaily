import "server-only";

export type SmsResult = { readonly ok: true; readonly providerId: string } | { readonly ok: false; readonly error: string };

/**
 * Messaging is an adapter, like KYC and payments: domain code never calls a
 * provider directly. Without credentials nothing is marked sent — messages stay
 * queued in the outbox and the UI must say so.
 */
export function smsConfigured(): boolean {
  return Boolean(process.env.SMS_API_KEY && process.env.SMS_PROVIDER);
}

export async function sendSms(input: {
  readonly phone: string;
  readonly body: string;
}): Promise<SmsResult> {
  const provider = process.env.SMS_PROVIDER ?? "";
  const apiKey = process.env.SMS_API_KEY ?? "";

  if (!apiKey || !provider) {
    return { ok: false, error: "SMS provider is not configured." };
  }
  if (provider !== "termii") {
    return { ok: false, error: `Unsupported SMS provider "${provider}".` };
  }

  try {
    const response = await fetch("https://api.ng.termii.com/api/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        to: input.phone,
        from: process.env.SMS_SENDER_ID ?? "1kDaily",
        sms: input.body,
        type: "plain",
        channel: "generic",
      }),
      signal: AbortSignal.timeout(8000),
    });

    const body = (await response.json().catch(() => null)) as
      | { message_id?: string; message?: string }
      | null;

    if (!response.ok || !body?.message_id) {
      return { ok: false, error: body?.message?.slice(0, 120) ?? `Provider returned ${response.status}.` };
    }

    return { ok: true, providerId: body.message_id };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message.slice(0, 120) : "The provider could not be reached.",
    };
  }
}
