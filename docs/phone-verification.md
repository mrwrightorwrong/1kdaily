# Phone verification

**Flow:** Profile → Verification → **Verify your phone number** → enter the number → choose
**Send SMS code** or **Call me with the code** → enter the six digits.

| Layer | Detail |
|---|---|
| Code storage | `phone_verification_codes` keeps only an HMAC-SHA256 hash, never the code |
| Delivery record | `vendor` (`termii` / `smartsms` / `kudisms`) and `channel` (`sms` / `voice`) are stored beside the hash |
| Expiry | 10 minutes |
| Attempts | 5 wrong attempts locks the code |
| Rate limit | 3 code requests per account per hour, across both channels |
| Single use | Confirmation consumes the code |
| Proof | On success, `user_verifications(kind='phone', status='verified', vendor=<real vendor>)` and the profile phone are updated; the event is audited with the channel |
| Isolation | Codes are scoped to the signed-in user; another account gets `missing` |

## Optional status

Phone verification is optional while provider approval is pending. A missing or unverified phone
does not block saving the profile, creating a plan, requesting a withdrawal or applying for a
loan. The UI labels it **Optional** and keeps the true **Unverified** state rather than implying
success. Customers can add a number now and verify it later from the same card.

## Delivery channels

**SMS (Termii)** uses `SMS_PROVIDER` / `SMS_API_KEY` / `SMS_SENDER_ID`. If Termii rejects the
send, the code is immediately invalidated and the form reports the provider error.

**Voice OTP (KudiSMS preferred)** uses `KUDISMS_API_TOKEN` and calls
`POST https://my.kudisms.net/api/voiceotp` with the number and code. Their docs state that sender
ID, app-name code and template code are required for SMS only; Voice OTP needs none of them. It
costs about ₦4.50 per request and bypasses SMS DND filtering.

**Voice OTP (SmartSMS fallback)** uses `SMARTSMS_API_TOKEN` and calls
`POST /io/api/client/v1/voiceotp/send/` with the number, code and the code row's UUID as `ref_id`.
The customer receives an automated call that reads the code aloud. This also bypasses SMS DND
filtering. The call is placed from a Lagos landline; a dedicated caller ID can be configured in
the SmartSMS dashboard. Provider selection is KudiSMS first, then SmartSMS.

A successful voice response means the call was **queued**, not that anyone answered. The UI says
"Calling … now" and only marks the number verified after the customer enters the correct code.
If the provider rejects the request, the code is invalidated and the real error is shown. When
Voice OTP is enabled, the form also offers "Didn't get the call? Send it by SMS" using the same
number.

Voice pricing is per answered second on SmartSMS (₦0.30/s, about ₦5.58 for a typical OTP;
unanswered and failed calls are free) and about ₦4.50 per request on KudiSMS.

## Configuration

```
KUDISMS_API_TOKEN=           # KudiSMS API key; preferred when set
SMARTSMS_API_TOKEN=          # SmartSMS API-x token; fallback
PHONE_HASH_PEPPER=           # optional, falls back to KYC_HASH_PEPPER
```

Set `KUDISMS_API_TOKEN` in Vercel, redeploy, then send a test call to your own number and enter
the code. Without either token the app shows only the SMS option — it never fakes a call.

## Tests

- `node tools/db/voice-otp-tests.mjs` — 8 assertions covering vendor/channel storage, SmartSMS and
  KudiSMS as the verified vendor, SMS defaults, rate limiting, wrong code, expiry and ownership.
- `node tools/db/phone-tests.mjs` — the original 7 assertions for the SMS path.

**Known blocker:** the Termii sender ID is still unapproved, so the SMS path reports the real
provider error until that is resolved. Voice OTP is the DND-safe alternative; KudiSMS Voice OTP
does not require a corporate sender ID once its API token is configured.
