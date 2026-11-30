# Phase 9 — Customer repayments

**Date:** 30 November 2026
**Status:** Complete. A borrower can pay towards a disbursed loan through Paystack; nothing changes until the provider is verified server-side.
**Evidence:** `tools/db/repayment-flow-tests.mjs` — 13/13 assertions. Browser journey: the repayments form renders, and a real checkout handoff reaches Paystack. Existing suites unaffected: 41/41 Phase 8, 46/46 RLS, 10/10 Phase 7 repayments.

---

## 1. What is built

| Layer | Delivered |
| --- | --- |
| Intents | `loan_repayment_intents` — reference, amount, idempotency key, status, provider reference, linked repayment |
| RPCs | `initiate_repayment` (customer), `fail_repayment` and `confirm_repayment` (service role only) |
| Provider | Reuses the Phase 4 Paystack adapter, signed webhook handling and verification rules |
| Return path | `/app/repayments/confirm` — verifies in the browser's absence, confirms idempotently, redirects with an honest result |
| Webhook | Handles repayment references separately from contribution references; duplicate events are acknowledged, never double-applied |
| Customer UI | `/app/repayments`: per-loan payment card, instalment table, recent payments, and result banners |

### The rule that matters

A repayment is never recorded from a click, a callback query string or a webhook body. The sequence is:

```
Pay now → initiate_repayment (intent, amount checked against the outstanding balance)
        → Paystack checkout
        → webhook (signature checked) ─┐
        → return URL                   ├→ server-side verify → confirm_repayment
                                       ↓        ↓
                    amount + currency match? ── no → fail, never post
                                       ↓ yes
                    record_repayment → Dr cash / Cr receivable / Cr interest income
                                    → allocate to instalments in order
                                    → close the loan when the last instalment is paid
```

A failed provider initialisation marks the intent `failed` and the form surfaces the failure. A successful confirmation is idempotent by intent and by provider reference.

---

## 2. Test evidence

| Area | Assertions |
| --- | --- |
| Initiation | owner can start an intent; a stranger cannot (`P0002`); overpayment refused; repeated idempotency key reuses the same intent |
| Authority | a customer cannot confirm their own repayment (`42501`); a failed intent cannot be confirmed |
| Confirmation | amount mismatch refused; server confirmation posts one balanced ledger transaction, links the repayment, allocates to the first instalment and writes an audit entry |
| Idempotency | replaying a confirmed intent creates no second ledger entry or repayment |
| Closure | paying the balance closes the loan and notifies the borrower |
| Isolation | another customer sees neither intents nor repayments |

Browser: the form defaults to the outstanding amount, and submitting it reaches a real Paystack checkout URL. The provider rejects reserved `.test` email domains, so this check used a real-format QA account that was deleted afterwards.

---

## 3. Deliberate limits

- **No stored payment methods.** Every repayment is a fresh hosted checkout; no card data touches 1kDaily.
- **No auto-debit.** Card auto-debit is a separate backlog item.
- **No repayment before disbursement.** The RPC refuses any loan that is not `disbursed`.
- **No false completion.** The UI only shows "verified" after the server confirms; a return with an unverified payment shows "pending — nothing recorded".

---

## 4. Remaining

1. Complete a real ₦ checkout in the browser once a real customer email is available, including the return-with-payment case.
2. Add repayment reminders to the notification phase (due-date based, not payment-based).
3. Surface repayment status in `/admin/finance` alongside reconciliation.
