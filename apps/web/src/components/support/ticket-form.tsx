"use client";

import { useActionState } from "react";
import { FormAlert, SelectField, TextField, TextareaField } from "@/components/forms/primitives";
import { Button } from "@/components/ui/primitives";
import { initialFormState } from "@/lib/form";
import { createSupportTicketAction } from "@/server/actions/support";

export function TicketForm() {
  const [state, action, pending] = useActionState(createSupportTicketAction, initialFormState);

  return (
    <form action={action} className="space-y-3">
      <SelectField id="category" label="What is it about?" name="category" required defaultValue="savings">
        <option value="savings">Savings</option>
        <option value="loan">Loan or repayment</option>
        <option value="identity">Verification</option>
        <option value="account">Account</option>
        <option value="other">Something else</option>
      </SelectField>
      <TextField id="subject" label="Subject" required maxLength={140} placeholder="A short summary" />
      <TextareaField
        id="body"
        label="How can we help?"
        required
        maxLength={2000}
        placeholder="Describe what happened. Never include a BVN, NIN, card number or password."
        hint="Do not send identity numbers or payment details here."
      />
      <FormAlert state={state} />
      <Button type="submit" variant="primary" size="md" disabled={pending}>
        {pending ? "Opening ticket…" : "Send to support"}
      </Button>
    </form>
  );
}
