"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneCall } from "lucide-react";
import { FormAlert, TextField } from "@/components/forms/primitives";
import { Button } from "@/components/ui/primitives";
import { initialFormState } from "@/lib/form";
import { confirmPhoneCodeAction, requestPhoneCodeAction } from "@/server/actions/phone";

export function PhoneVerification({
  currentPhone,
  voiceEnabled,
}: {
  readonly currentPhone: string | null;
  readonly voiceEnabled: boolean;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState(currentPhone ?? "");
  const [usedVoice, setUsedVoice] = useState(false);
  const [requestState, requestAction, requesting] = useActionState(
    requestPhoneCodeAction,
    initialFormState,
  );
  const [confirmState, confirmAction, confirming] = useActionState(
    confirmPhoneCodeAction,
    initialFormState,
  );

  useEffect(() => {
    if (confirmState.status === "success") router.refresh();
  }, [confirmState.status, router]);

  return (
    <div className="mt-3 rounded-xl border border-line bg-canvas p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[0.75rem] font-medium text-ink-900">Verify your phone number</p>
        <span className="rounded-full bg-surface px-2 py-0.5 text-[0.5625rem] font-medium text-muted ring-1 ring-line">
          Optional
        </span>
      </div>
      <p className="mt-0.5 text-[0.625rem] leading-relaxed text-muted">
        Optional. We send a six-digit code by SMS{voiceEnabled ? ", or call and read it aloud" : ""}.
        You can skip this and verify later — it does not block saving your profile or using your
        account.
      </p>

      {requestState.status === "success" ? (
        <div className="mt-3 space-y-3">
          <div
            role="status"
            className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-[0.6875rem] leading-relaxed text-brand-800"
          >
            {requestState.message}
          </div>

          <form action={confirmAction} className="space-y-3">
            <input type="hidden" name="phone" value={phone} />
            <TextField
              id="phone_code"
              name="code"
              label="Six-digit code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              error={confirmState.fieldErrors?.code}
            />
            <FormAlert state={confirmState} />
            <Button type="submit" size="sm" variant="primary" disabled={confirming}>
              {confirming ? "Checking…" : "Confirm code"}
            </Button>
          </form>

          {voiceEnabled && usedVoice ? (
            <form
              action={requestAction}
              className="border-t border-line pt-2"
            >
              <input type="hidden" name="phone" value={phone} />
              <input type="hidden" name="channel" value="sms" />
              <p className="text-[0.625rem] text-subtle">
                The call reads the code aloud. Use headphones if other people are nearby.
              </p>
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => setUsedVoice(false)}
                disabled={requesting}
              >
                {requesting ? "Sending SMS…" : "Didn't get the call? Send it by SMS"}
              </Button>
            </form>
          ) : null}
        </div>
      ) : (
        <form action={requestAction} className="mt-3 space-y-3">
          <TextField
            id="phone_number"
            name="phone"
            type="tel"
            label="Phone number"
            placeholder="+234 803 000 0000"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            required
            error={requestState.fieldErrors?.phone}
            hint="International format. Nigerian local numbers are converted automatically."
          />
          <FormAlert state={requestState} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              name="channel"
              value="sms"
              size="sm"
              variant={voiceEnabled ? "secondary" : "primary"}
              onClick={() => setUsedVoice(false)}
              disabled={requesting}
            >
              {requesting && !usedVoice ? "Sending SMS…" : "Send SMS code"}
            </Button>
            {voiceEnabled ? (
              <Button
                type="submit"
                name="channel"
                value="voice"
                size="sm"
                variant="primary"
                onClick={() => setUsedVoice(true)}
                disabled={requesting}
              >
                <PhoneCall className="size-3.5" aria-hidden />
                {requesting && usedVoice ? "Placing call…" : "Call me with the code"}
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </div>
  );
}
