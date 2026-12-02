# Customers (staff directory)

**Route:** `/admin/users` · **Permission:** `users:read` to view, `users:manage` to change access.

The directory searches name, email and phone, and filters by status. Emails live in
`auth.users`, so they are read through `admin_list_users`, a security-definer function that
checks `users:read`. No identity document or BVN/NIN value is returned.

## Changing access

`admin_set_user_status` requires `users:manage`, a reason of at least ten characters, and refuses
self-changes. Every change writes `user.status_changed` to the audit log with the previous and new
status, the actor and the reason.

| Status | Effect |
|---|---|
| `active` | Normal access |
| `restricted` | Recorded flag (no route restriction yet) |
| `suspended` | Sign-in blocked through Supabase Auth |
| `closed` | Sign-in blocked through Supabase Auth |

The server action updates the Auth ban first, then records the status. If the database call fails,
the Auth state is put back so the two cannot diverge. Suspending or closing uses a long
`ban_duration`; reinstating clears it. Existing access tokens remain valid until they expire, so the
copy says **new sign-ins are blocked** rather than claiming instant revocation.

## Tests

`node tools/db/admin-users-tests.mjs` — 8 assertions covering permission denial, reason length,
suspend + audit, reinstatement, self-change refusal, directory permissions, search and filtering.
