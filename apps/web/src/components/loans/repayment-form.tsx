"use client";

import { useEffect, useState } from "react";
import { useActionState } from "react";
import { FormAlert, TextField } from "@/components/forms/primitives";
import { Button } from "@/components/ui/primitives";
import { initialFormState } from "@/lib/form";
import { startRepaymentAction } from "@/server/actions/repayments";

export function RepaymentForm({
  applicationId,
  defaultAmount,
  reference,
}: {
  readonly applicationId: string;
  readonly defaultAmount: string;
  readonly reference: string;
}) {
  const [state, action, pending] = useActionState(startRepaymentAction, initialFormState);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  // Generated after mount so the server render and first client render agree.
  useEffect(() => setIdempotencyKey(crypto.randomUUID()), []);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="application_id" value={applicationId} />
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <TextField
        id={`repayment_amount_${applicationId}`}
        name="amount"
        label="Amount (₦)"
        inputMode="decimal"
        required
        defaultValue={defaultAmount}
        error={state.fieldErrors?.amount}
        hint={`${reference} · the amount below covers the next instalment. You can pay more.`}
      />
      <FormAlert state={state} />
      <Button type="submit" variant="primary" size="md" disabled={pending || !idempotencyKey}>
        {pending ? "Opening secure payment…" : "Pay now"}
      </Button>
      <p className="text-[0.625rem] leading-relaxed text-subtle">
        Nothing is recorded until Paystack confirms the payment. This screen never shows a payment
        as complete before the server verifies it.
      </p>
    </form>
  );
}
