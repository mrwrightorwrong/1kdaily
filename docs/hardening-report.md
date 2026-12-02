# Hardening pass — security, accessibility and reliability

**Date:** 1 December 2026
**Scope:** database privileges, ledger edge cases, provider calls, WCAG A/AA on the main flows.
**Evidence:** 158 database assertions across 9 suites; axe reports **0 violations** on 10 audited pages.

---

## 1. Findings that were real bugs

### Zero-value ledger lines blocked fee-free products
`app.post_transaction` rejected any line with `amount_kobo = 0`. That made two legitimate cases impossible:

- a loan whose processing and insurance fees are both zero could not be disbursed;
- an interest-free repayment could not post, because the interest credit was zero.

**Fix:** zero lines are omitted (they carry no accounting meaning), and at least two non-zero lines are still required. The deferred balance trigger is unchanged, so every transaction still balances. Tests cover a fee-free disbursement and an interest-free repayment.

### Provider calls could hang a server action
`paystack.initializeTransaction` had no timeout. A stalled provider would hold the request open. Added a 15-second abort; the existing failure path already marks the intent/contribution failed.

### Messaging tables had RLS disabled
`sms_templates`, `sms_messages`, `sms_attempts` and `notification_deliveries` carried no client grants, so nothing was exposed — but RLS is now enabled as defence in depth. Only `sms_templates` has a read policy.

### A fixture role granted more than intended
`verifier.tests@1kdaily.test` still held `risk_officer` from an earlier UI test, and `risk_officer` legitimately holds `audit:read`. The RLS suite caught it. The stale grant was removed; the day-to-day admin account already holds the role.

### Audit-leak scanner matched UUIDs
The suite flagged 11-digit runs inside UUIDs and references. The detector now requires a standalone 11-digit token (not adjacent to hex characters or dashes), so a genuine BVN/NIN still fails the check while IDs do not.

---

## 2. Accessibility fixes (axe WCAG 2.1 A/AA)

| Issue | Fix |
|---|---|
| Muted text at 4.47:1 on the canvas | `--kd-muted` darkened to `#5b6b80` (5.12:1) |
| Subtle text at 2.41:1 | `--kd-subtle` darkened to `#62718a` (4.65:1) |
| "Daily" wordmark at 3.29:1 | light tone now uses `brand-700` (5.02:1 on white) |
| Danger badges at 4.41:1 on `danger-50` | new `danger-700` token (5.91:1) with a dark-mode override |
| Calendar paid day: white on `brand-600` (3.29:1) | `brand-700` (5.02:1) |
| Faded out-of-month calendar cells dropped to 1.5–1.8:1 | status colours are applied only inside the shown month; neighbouring days render as plain muted numbers |
| Profile link exposed only initials while labelled "Account" | accessible name is now `Account menu, AB` |

Audited pages: sign-in, offline, dashboard, loans, repayments, notifications, support, admin dashboard, admin loans, admin finance.

---

## 3. Content Security Policy

A nonce-based policy is now enforced on production builds (including `next start`); development stays relaxed because the dev overlay uses eval and websockets.

```
default-src 'self';
script-src 'self' 'nonce-…' 'strict-dynamic';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self' https://<project>.supabase.co wss://<project>.supabase.co;
frame-src 'none'; object-src 'none'; base-uri 'self';
form-action 'self'; frame-ancestors 'none';
manifest-src 'self'; worker-src 'self'; upgrade-insecure-requests
```

- Next.js applies the nonce to its framework scripts and inline bootstrap; the theme script carries it explicitly.
- `style-src 'unsafe-inline'` is deliberate: React style attributes and Next's injected styles cannot be nonced. Scripts do not have that exception.
- The offline page's inline `onclick` was replaced with a link so it works under the policy.
- Verified with `securitypolicyviolation` listeners across sign-in, dashboard, plans, loans, notifications, support and five admin screens: **0 violations**, theme toggle, server actions and the service worker all work.

---

## 4. Suites after the changes

| Suite | Result |
|---|---|
| Ledger | 22/22 |
| Loans | 5/5 |
| Repayments (Phase 7) | 10/10 |
| RLS and identity protection | 46/46 |
| Guarantors and collateral | 41/41 |
| Repayment intents | 13/13 |
| Reminders | 5/5 |
| Preferences and support | 9/9 |
| Hardening (new) | 7/7 |
| **Total** | **158** |

---

## 5. Known risks, not fixed here

1. **`style-src 'unsafe-inline'`** remains; removing it needs a nonce-aware styling approach.
2. **Rate limiting** beyond Supabase Auth defaults is still absent on server actions and the cron endpoints (the latter are bearer-protected).
3. **Resend is partially verified** — DKIM live, SPF/DMARC TXT still missing.
4. **Termii has no approved sender ID**, so live SMS will fail and be recorded as failed rather than sent.
5. **Admin analytics loads ledger rows into the app** for the 7-day chart (capped at 20,000). At real volume this should become a SQL aggregate/RPC.
