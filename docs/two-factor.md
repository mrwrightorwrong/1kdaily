# Two-factor authentication (TOTP)

**Where:** Security page → **Two-factor authentication** · **Challenge:** `/mfa`

1. The customer chooses **Enable authenticator**.
2. Supabase returns a TOTP QR code and manual key; the page shows both.
3. The customer enters the six-digit code. Nothing is reported as enabled until
   `supabase.auth.mfa.verify` succeeds.
4. A verified factor is listed with its name and creation date and can be removed.

## Sign-in enforcement

The middleware checks the **validated access token** through
`getAuthenticatorAssuranceLevel(token)`, because `getUser()` alone returns a session user without
the factor list. When a verified factor exists and the session is still `aal1`, requests to `/app`,
`/admin` and `/onboarding` are redirected to `/mfa?next=…`. The challenge upgrades the session to
`aal2`, then returns to the requested page.

If the assurance check is unavailable, the middleware fails open rather than locking everyone out.
No page claims protection it does not have.

## Recovery

Removing the factor requires an `aal2` session (the middleware ensures this). If a customer loses
the device, support must verify their identity through the existing process before removing the
factor through the Supabase dashboard. There is no email-only bypass.

## Notes

- Supabase TOTP is enabled for the project; phone MFA remains disabled.
- Unverified factors left by an abandoned enrolment are removed automatically before a new
  enrolment starts.
- The QR code and manual key are shown only during enrolment and are never stored by 1kDaily.

## Verification

Production end-to-end run: enrolment → verified factor → fresh browser sign-in redirected to
`/mfa` → TOTP challenge completed → factor removed. The temporary factor was cleaned up.
