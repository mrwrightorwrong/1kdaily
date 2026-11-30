# Phase 12 — Offline shell

**Date:** 1 December 2026
**Status:** Complete. The app registers a versioned service worker that caches only static assets and serves a branded offline page when navigation fails.
**Evidence:** 6/6 browser checks — registration, cache contents, offline navigation, no financial figures while offline, and recovery online.

---

## 1. What is built

| File | Purpose |
|---|---|
| `public/sw.js` | Versioned cache (`1kdaily-v1`), precached shell, navigation network-first with static fallback, stale old caches removed on activation |
| `public/offline.html` | Self-contained, theme-aware offline page with a retry button |
| `src/components/pwa/service-worker.tsx` | Client registration from the root layout, production only, failures ignored |

### The caching boundary

- **Cached:** `/offline.html`, `/icon.png`, `/brand/logo-loader.webp`, `/_next/static/*`, `/manifest.webmanifest`.
- **Never cached:** `/api/*`, `/auth/*`, document responses and any personal or financial data.

While offline, the fallback explicitly says balances and records are unaffected and live in the ledger. It displays **no** balance, percentage or transaction figure — nothing that could be mistaken for current data.

---

## 2. Test evidence

| Check | Result |
|---|---|
| Service worker controls the page | PASS |
| Offline shell and icon pre-cached | PASS |
| Offline navigation renders "You are offline" | PASS |
| Offline page contains no currency figure | PASS |
| App returns to normal when back online | PASS |
| Admin sidebar stays navy in dark mode | PASS (`rgb(11, 23, 57)`) |

The dark-mode sidebar bug was a variant mismatch: `lg:bg-ink-900` was not matched by the global `.dark .bg-ink-900` override, so the dark token (`#f1f5ff`) won. Navy surfaces now use an explicit `lg:bg-[#0B1739]`.

---

## 3. Remaining

1. Optional push notifications (needs a provider and explicit consent).
2. Background sync for a queued contribution when connectivity returns — deliberately not built: a financial action must be confirmed, never silently replayed.
