# Browser regression suite

**Script:** `tools/qa/regression.mjs` · **npm:** `npm run qa:regression`

Read-only production smoke test covering the public site, every customer page, every staff page,
the unauthenticated redirect, the customer/staff boundary, mobile overflow and the audited CSV
download. It does not change customer, financial or configuration data.

## Run

Use two fixture accounts without MFA:

```powershell
$env:E2E_STAFF_EMAIL="boapetglobal@gmail.com"
$env:E2E_STAFF_PASSWORD="..."
$env:E2E_CUSTOMER_EMAIL="alice.tests@1kdaily.test"
$env:E2E_CUSTOMER_PASSWORD="..."
npm run qa:regression
```

Optional:

```powershell
$env:E2E_BASE_URL="https://1kdaily.vercel.app"
$env:E2E_BROWSER="C:\path\to\chrome.exe"
```

The staff account must have enough roles to view the reports page (`reports:export`). The customer
account must have completed onboarding and must not have a verified MFA factor; the script fails
clearly if it is challenged.

## What it asserts

- Home renders the brand and sends HSTS, CSP and frame-deny headers.
- Signed-out `/app` redirects to `/sign-in`.
- All 13 customer pages render with a heading, no crash and no `Not yet implemented`.
- A customer opening `/admin/users` is denied.
- The customer dashboard has no horizontal overflow at 390px and saves a screenshot.
- All 13 staff pages render, including settings, risk policy, products and support.
- The savings report downloads as a CSV with a customer-email column.

Screenshots go to `.screens/regression/` (git-ignored).

## Not covered here

- Live KudiSMS voice calls, because they ring a real phone.
- MFA enrolment/challenge, which mutates a factor. It is covered by the manual production run and
  the security audit; if automated later, use a dedicated account and a service-role cleanup.
- Financial mutations such as withdrawals, loan decisions and password changes.
- Database permissions and RLS; those remain in `tools/db/*-tests.mjs`.
