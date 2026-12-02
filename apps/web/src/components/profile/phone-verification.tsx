"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FormAlert, TextField } from "@/components/forms/primitives";
import { Button } from "@/components/ui/primitives";
import { initialFormState } from "@/lib/form";
import { confirmPhoneCodeAction, requestPhoneCodeAction } from "@/server/actions/phone";

export function PhoneVerification({ currentPhone }: { readonly currentPhone: string | null }) {
  const router = useRouter();
  const [phone, setPhone] = useState(currentPhone ?? "");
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
      <p className="text-[0.75rem] font-medium text-ink-900">Verify your phone number</p>
      <p className="mt-0.5 text-[0.625rem] leading-relaxed text-muted">
        We send a six-digit code by SMS. It expires in 10 minutes and is never shown in the app.
      </p>

      {requestState.status === "success" ? (
        <form action={confirmAction} className="mt-3 space-y-3">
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
          <Button type="submit" size="sm" variant="primary" disabled={requesting}>
            {requesting ? "Sending code…" : "Send code"}
          </Button>
        </form>
      )}
    </div>
  );
}
