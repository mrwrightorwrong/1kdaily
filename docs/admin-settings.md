# Settings (staff)

**Route:** `/admin/settings` · **View:** `admin:read` · **Publish:** `config:write`

The Settings screen manages the **loan eligibility policy**. Product prices, fees and tenors stay
under `/admin/products` so there is one place for each kind of rule. The **risk policy** has its own
versioned page at `/admin/settings/risk`; see `docs/admin-risk.md`.

## Why versions, not edits

Every eligibility assessment stores the policy version it used. Editing the active row in place
would make old assessments impossible to reproduce. Publishing therefore:

1. Validates the new configuration.
2. Marks the current policy inactive.
3. Inserts a new active version.
4. Leaves every previous row byte-for-byte unchanged.
5. Writes `config.eligibility_policy_published` to the audit log with the before/after policy and
   the reason.

## Fields

| Key | Meaning | Range |
|---|---|---|
| `maxMultiplier` | Maximum multiple of eligible savings | 1–10 |
| `minSavingsKobo` | Minimum eligible savings | ≥ 0 |
| `minTenureDays` | Minimum savings tenure | 1–365 days |
| `minConsistencyPercent` | Minimum contribution consistency | 0–100% |
| `maxDtiPercent` | Maximum debt-to-income | 1–100% |
| `maxTenorMonths` | Maximum loan tenor | 1–60 months |
| `maxLoanKobo` | Absolute loan ceiling | ≥ ₦100 |

Version labels look like `2026-12` or `2026-12-b`. The form generates the next free label; existing
labels are rejected. A reason of at least ten characters is required.

## Security

- The page reads with the service role only after checking `admin:read`.
- Publishing is a security-definer function that checks `config:write` itself.
- Provider credentials are not displayed or stored here; they remain environment configuration.

## Tests

`node tools/db/settings-tests.mjs` — 6 assertions covering permission denial, reason length,
invalid ranges, duplicate versions, activation/history preservation and malformed version labels.
