# Phase 10 — Admin analytics and product configuration

**Date:** 30 November 2026
**Status:** Complete. The operations console reports real database figures and super admins can configure products; every edit is audited.
**Evidence:** Browser checks — live KPIs render, the loader appears on a throttled admin navigation, product configuration is restricted to `config:write`. Favicon and manifest icons are served from the supplied artwork.

---

## 1. What is built

| Surface | Delivered |
|---|---|
| `/admin` | Live KPI cards from `user_profiles`, `identity_documents`, `savings_plans`, ledger accounts, `loan_applications`, repayment schedules and reconciliation exceptions |
| Queue counts | Withdrawal requests, loan applications, KYC backlog and reconciliation exceptions, each permission-gated and linked to its queue |
| Cash-flow chart | Seven-day originations vs repayments, derived from ledger 1200 (loan receivable) entries — no estimated figures |
| `/admin/finance` | Verified repayments, outstanding loans, reconciliation runs and unresolved exceptions (Phase 9) |
| `/admin/products` | Savings and loan product configuration for `config:write`; amount limits, fees in basis points, tenors, eligibility flags and active state |
| `/admin/loading.tsx` | `BrandLoader` shown while an admin route resolves — the brand animation is now visible on navigation, not only on first boot |
| Icons | `app/icon.png` plus 192/512/maskable PNGs cropped from the supplied lockup; manifest updated |

### Permission boundaries

A KPI whose permission is missing shows **"Restricted"**, never a zero that could be mistaken for a real figure. Product editing requires `config:write` (only the platform owner holds it); the day-to-day admin can read and action loans, finance, KYC and collateral but cannot change configuration.

---

## 2. Integrity rules

- **No sample data.** Every number on the dashboard comes from a query; an empty table renders zero or "no data", never a placeholder figure.
- **Read-only analytics.** The dashboard does not mutate anything, and the chart reads ledger postings rather than displayed balances.
- **Audited configuration.** Each product save writes `before_state`, `after_state`, actor and reason to `audit_logs`.
- **Future-only changes.** Editing a product does not re-price accepted offers or existing loans; those carry their own frozen snapshots.

---

## 3. Test evidence

| Check | Result |
|---|---|
| Live-query badge, no stale placeholder copy | PASS |
| Registered users / fee income render real values | PASS (16 users, ₦0 fee income at test time) |
| Owner opens product configuration | PASS |
| Admin without `config:write` is blocked | PASS |
| Brand loader visible during throttled admin navigation | PASS |
| `/icon.png` and `/manifest.webmanifest` served | PASS (image/png) |

---

## 4. Remaining

1. Notification preferences and the support screens (Phase 11).
2. Service worker / offline caching (Phase 12).
3. Resolve-reconciliation-exception action with a written reason, so `/admin/finance` can close findings as well as report them.
