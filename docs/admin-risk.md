# Risk indicators (staff)

**Route:** `/admin/risk` · **Permission:** `loans:read` · **Read only**

The page reports raw indicators from stored records and applies the **active risk policy** as
attention flags. It deliberately does **not** score, rank, approve, decline or restrict anyone.

| Indicator | Source |
|---|---|
| Overdue installments and unpaid amount | `loan_repayment_schedules` past due, not paid/cancelled/reversed |
| Loans with overdue | Distinct applications behind those schedules |
| Oldest overdue date | Earliest overdue `due_date` |
| Live plans behind | Active/paused/suspended plans whose paid days are below the amount due to date |
| Savings shortfall | Sum of that gap |
| KYC review queue | Pending/needs-review identity documents; stale count over the policy age (requires `kyc:read`) |
| Guarantors waiting | Invited or accepted, not verified |
| Collateral waiting | Submitted, pending verification or under review |
| Eligibility checks (30 days) | Assessment count, eligible count and most common binding constraint |

## Flags

`admin_risk_flags()` reads the active `risk_policies` version and returns warning/critical counts for
overdue installments and savings shortfall, plus stale review counts. The page shows the policy
version, total critical/warning flags and per-row badges.

Starting policy `2026-12`: overdue warning 7 days / critical 30 days, savings shortfall warning 10% /
critical 25%, review queues stale after 7 days. Super admins can publish a new version at
`/admin/settings/risk`; flags are recomputed from the active version.

Flags are **attention markers only**. They never block a customer, change a loan, or trigger an
automatic decision.

## What it does not do

- No risk score or band.
- No automatic account restriction.
- No approvals or declines.
- No identity numbers, documents or BVN/NIN.

`admin_risk_snapshot`, `admin_risk_overdue` and `admin_risk_flags` are security-definer functions that
check `loans:read`; the page also gates on the same permission. Every query is read-only.

## Tests

- `node tools/db/risk-tests.mjs` — 5 assertions covering permission denial for both functions,
  overdue counts/amounts, the overdue queue's customer and amount, and savings exposure.
- `node tools/db/risk-policy-tests.mjs` — 8 assertions covering the starting policy, permission
  denial, reason length, inverted thresholds, duplicate versions, activation/history preservation
  and computed flags.

