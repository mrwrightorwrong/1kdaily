# Phone verification

**Flow:** Profile → Verification → **Verify your phone number** → enter the number → receive a
six-digit SMS → enter the code.

| Layer | Detail |
|---|---|
| Code storage | `phone_verification_codes` keeps only an HMAC-SHA256 hash, never the code |
| Expiry | 10 minutes |
| Attempts | 5 wrong attempts locks the code |
| Rate limit | 3 code requests per account per hour |
| Single use | Confirmation consumes the code |
| Proof | On success, `user_verifications(kind='phone', status='verified', vendor='termii')` and the profile phone are updated; the event is audited |
| Isolation | Codes are scoped to the signed-in user; another account gets `missing` |

**Delivery:** the SMS goes through the existing Termii adapter. If Termii rejects the send, the
code is immediately invalidated and the form reports the provider error — no fake "code sent".

**Current blocker:** the Termii account has no approved sender ID, so live sends will fail until
one is approved. The flow is otherwise complete and covered by `tools/db/phone-tests.mjs` (7/7).

**Pepper:** `PHONE_HASH_PEPPER` is optional and falls back to `KYC_HASH_PEPPER`. Rotating it
invalidates pending codes only.
