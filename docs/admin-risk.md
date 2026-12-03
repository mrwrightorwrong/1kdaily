# Risk indicators (staff)

**Route:** `/admin/risk` · **Permission:** `loans:read` · **Read only**

The page reports raw indicators from stored records. It deliberately does **not** score, rank,
approve or decline anyone, and no thresholds are configured yet. Risk policies are a separate
design decision.

| Indicator | Source |
|---|---|
| Overdue installments and unpaid amount | `loan_repayment_schedules` past due, not paid/cancelled/reversed |
| Loans with overdue | Distinct applications behind those schedules |
| Oldest overdue date | Earliest overdue `due_date` |
| Live plans behind | Active/paused/suspended plans whose paid days are below the amount due to date |
| Savings shortfall | Sum of that gap |
| KYC review queue | Pending/needs-review identity documents; stale count over 7 days (requires `kyc:read`) |
| Guarantors waiting | Invited or accepted, not verified |
| Collateral waiting | Submitted, pending verification or under review |
| Eligibility checks (30 days) | Assessment count, eligible count and most common binding constraint |

## What it does not do

- No risk score or band.
- No automatic account restriction.
- No approvals or declines.
- No identity numbers, documents or BVN/NIN.

`admin_risk_snapshot` and `admin_risk_overdue` are security-definer functions that check
`loans:read`; the page also gates on the same permission. Every query is read-only.

## Tests

`node tools/db/risk-tests.mjs` — 5 assertions covering permission denial for both functions,
overdue counts/amounts, the overdue queue's customer and amount, and savings exposure.
