# Reports (staff)

**Route:** `/admin/reports` · **Permission:** `reports:export`

Four CSV exports: savings plans, withdrawals, loan applications and repayments. A date range
defaults to the last 30 days and uses **West Africa Time** boundaries. Each export is audited as
`report.exported` with the actor, report type, range and row count. If the audit entry cannot be
written, the CSV is not returned.

## What is included

| Report | Rows | Key fields |
|---|---|---|
| Savings plans | Plans created in range | Customer, plan, status, daily amount, paid to date, scheduled to date, missed days |
| Withdrawals | Requests in range | Customer, amount, status, plan, decision reason, payout reference, paid date |
| Loan applications | Applications created in range | Customer, requested amount, tenor, latest offer principal/total, status, disbursement |
| Repayments | Repayments paid in range | Customer, application reference, amount, provider, provider reference |

Amounts are exported in naira with two decimals. BVN/NIN, identity documents, ledger entries,
passwords and tokens are never included.

## Safety

- Every cell is quoted and values starting with `=`, `+`, `-`, `@`, tab or carriage return are
  prefixed with an apostrophe to prevent spreadsheet formula injection.
- The route re-checks `reports:export`; the SQL functions check it again and allow the service role
  only for the audited server route.
- The file is generated in memory, sent with `no-store`, and named
  `1kdaily-<report>-<from>_<to>.csv`.

## Tests

`node tools/db/report-tests.mjs` — 7 assertions covering permission denial, savings data,
date filtering, the withdrawal/loan/repayment joins and reversed ranges.
