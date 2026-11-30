# Phase 11 — Notification preferences, messaging and support

**Date:** 1 December 2026
**Status:** Complete for in-app, email-ready and SMS-outbox delivery plus a support loop. Live SMS sending is off until provider credentials are supplied; no message is ever reported as sent without provider acceptance.
**Evidence:** `tools/db/notification-tests.mjs` — 9/9 assertions. Channel dispatch probe: one notice produced exactly two delivery records, a replay produced none. UI checks: 6/6 (preferences, support, admin queue, legible sidebar).

---

## 1. What is built

| Layer | Delivered |
|---|---|
| Preferences | One `notification_preferences` table (category × channel) replacing the Phase 3 savings-only table; reminder time preserved; marketing off until opted in; in-app security notices cannot be muted |
| Long-term memory | `notification_preferences` keeps user choices; `notification_deliveries` records what happened to each notification on each channel |
| Messaging | `sms_templates`, `sms_messages`, `sms_attempts` outbox with a Termii adapter behind an interface; domain code never calls the provider |
| Dispatch | Daily cron reads unread notifications, respects preferences, sends email through the Resend adapter and queues SMS through the outbox; every outcome is recorded |
| Support | `/app/support` with FAQ and private tickets; `/admin/support` queue with staff replies; replying notifies the customer and is delivered through chosen channels |
| Sidebar | Admin navigation contrast fixed — links and labels are readable on the navy plate |

### The architecture rule

Domain events write notifications. The messaging service decides channel, template, provider and retry. A provider is an adapter, like KYC and payments. Nothing records `sent` from a click or a queued row: email status comes from Resend's response, SMS status from the provider's acceptance and an attempted record.

---

## 2. Test evidence

| Area | Assertions |
|---|---|
| Defaults | 12 rows per account; marketing disabled; SMS off until opted in |
| Changes | a customer can enable SMS reminders with a custom time; in-app security cannot be muted (`22023`) |
| Tickets | a customer can open a ticket; weak content refused; customer cannot reply as staff (`42501`); staff reply answered the ticket and notified the customer; another customer sees none |
| Dispatch | one notice → two delivery records; replay → no new records; unauthorized cron request → `401` |

---

## 3. Deliberate limits

- **No bulk sending from this phase.** The outbox exists; campaign filters and budget controls are not built.
- **SMS needs credentials.** With `SMS_PROVIDER`/`SMS_API_KEY` absent, messages stay `queued` and the delivery record shows the truth.
- **No auto-debit.** The economics (fee share of a ₦1,000 daily charge) and recurring-charge consent need product and legal decisions first — see `docs/backlog-sms-and-autodebit.md`.
- **Support replies are synchronous.** No SLA timers or assignment rules yet.

---

## 4. Remaining

1. Supply Termii credentials to turn queued SMS into delivered messages; then verify one live send and observed retries.
2. Provider delivery webhooks and cost/credit monitoring for SMS.
3. Phase 12 — service worker and offline caching.
