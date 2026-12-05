# Security audit — December 2026

Scope: authentication, MFA, RLS, server actions, service-role usage, uploads, webhooks, CSV
exports, rate limits, headers and money integrity.

## Verified controls

| Area | Result |
|---|---|
| RLS | Every table in `public` has RLS enabled; no `using (true)` write policies |
| Security-definer functions | No function executable by `anon`; the customer-facing and staff functions reviewed here check `auth.uid()` or a permission |
| Paystack webhook | HMAC over raw body, event idempotency, transaction re-verification |
| Cron routes | Bearer secret, now compared in constant time |
| MFA | TOTP verified through Supabase; protected routes redirect `aal1` sessions to `/mfa`; unenrolling a verified factor requires `aal2` (tested directly against Supabase) |
| Money | Integer kobo, balanced ledger enforced; zero/negative lines rejected |
| CSV exports | Permission re-check, audit-before-send, formula-injection protection, no BVN/NIN |
| Uploads | Private bucket, size/MIME limits, and now file-signature checks (PDF/JPEG/PNG/WebP) |
| Open redirect | `safeNextPath` on sign-in and auth callbacks |
| Headers | CSP nonce, frame deny, nosniff, referrer policy, HSTS |
| Dependencies | `npm audit` reports 0 vulnerabilities across production and dev |

## Fixes in this pass

1. **Staff account takeover / lockout** — an operations admin with `users:manage` could suspend or
   close a staff account, including a Super admin. The SQL function now refuses staff status changes
   unless the caller holds `config:write` (Super admin). Customers remain manageable by operations.
2. **MFA coverage** — `/guarantee/*` now requires `aal2` for accounts with a verified factor. That
   path can accept a financial guarantee, so password-only access was too weak.
3. **Upload disguise** — collateral documents were checked by browser-supplied MIME type only. The
   server now verifies PDF/JPEG/PNG/WebP magic bytes before uploading.
4. **Support-ticket abuse** — limited to five new tickets per customer per hour.
5. **Password changes** — other sessions are revoked after a successful password change.
6. **Cron secret** — constant-time comparison in all three cron routes.
7. **HSTS** — two-year max-age with subdomains.
8. **Error leakage** — sign-in no longer echoes internal exception text.
9. **Defence in depth** — notification and preference reads explicitly filter by the signed-in user
   even though RLS already restricts them.

## Remaining risks / decisions

- **MFA fails open** if the assurance check itself is unavailable. This avoids locking everyone out;
  a monitoring alert should be added for repeated assurance failures.
- **Sign-in rate limiting** relies on Supabase Auth. Application-level IP throttling is not present.
- **Support replies** are gated by `users:read`; there is no dedicated `support:write` permission.
- **Risk flags** are attention-only; no automatic restriction exists by design.
- **Provider approvals** (Termii sender ID, SmartSMS) remain external blockers. KudiSMS Voice OTP is
  live and preferred.
- **Admin user list** is capped at 200 rows per query; a future directory search should paginate.

## Test status

RLS **46/46**, hardening **8/8**, admin users **10/10**, phone **7/7**, voice **8/8**, plus the
existing savings, withdrawals, reports, settings and risk suites. The read-only browser regression
suite (`npm run qa:regression`) covers 32 public, customer and staff checks.
