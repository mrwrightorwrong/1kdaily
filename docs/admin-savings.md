# Savings oversight (staff)

**Route:** `/admin/savings` · **Permission:** `savings:read` · **Read only**

Two security-definer functions power the page:

| Function | Purpose |
|---|---|
| `admin_savings_overview(search, status, attention, limit)` | One row per plan with customer, product, paid/due amounts, paid/missed/grace days and next due date |
| `admin_savings_totals()` | Plan counts plus paid, scheduled-to-date, missed and grace totals |

“Paid to date” sums `savings_plan_days.paid_kobo`; “scheduled to date” sums `expected_kobo` for
days on or before today, regardless of day status, so missed obligations stay visible. Nothing is
estimated and no ledger figure is recomputed here.

“Needs attention” counts live plans whose paid amount is below the amount scheduled to date, plus
missed and grace days on those plans. Cancelled plans remain visible for history but are not
treated as outstanding work.

## Why read only

Plan creation, payment confirmation, reversal, pause/resume, cancellation and withdrawal decisions
already have their own audited actions. Adding edit buttons here would create a second path to the
same financial state, so this screen intentionally changes nothing. It links to the customer record
for account-level actions.

## Tests

`node tools/db/admin-savings-tests.mjs` — 7 assertions covering permission denial, listing
customer/amount fields, status filtering, live-only attention filtering, email search, and totals
reconciling with the listed rows.
