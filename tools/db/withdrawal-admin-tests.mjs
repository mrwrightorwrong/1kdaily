/**
 * Admin withdrawal decisions and payout posting. Each case is rolled back.
 * Run: node tools/db/withdrawal-admin-tests.mjs
 */
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.migrate.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const REF = env.SUPABASE_PROJECT_REF;
const A = "11111111-1111-1111-1111-111111111111";
const FINANCE = "33333333-3333-3333-3333-333333333333";
const PLAN = "cccccccc-0000-4000-8000-000000000001";
const BANK = "dddddddd-0000-4000-8000-000000000001";
const WITHDRAWAL = "eeeeeeee-0000-4000-8000-000000000001";
const claims = (id) => JSON.stringify({ sub: id, role: "authenticated", aud: "authenticated" });

const results = [];
const row = (r) => r.rows[0] ?? {};
const check = (name, cond, detail = "") => {
  results.push(cond);
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `\n      ${detail}`}`);
};

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await r.text();
  let payload;
  try { payload = JSON.parse(text); } catch { payload = text; }
  return { ok: r.ok, rows: Array.isArray(payload) ? payload : [], error: r.ok ? null : text };
}

const asUser = (id) => `
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(id)}', true);
`;

const setup = `
  insert into public.financial_accounts (code, name, account_type, normal_side, owner_kind, owner_id)
  values ('2200-${A}', 'User savings liability', 'liability', 'credit', 'user', '${A}')
  on conflict (code) do nothing;

  insert into public.savings_plans
    (id, user_id, product_id, name, daily_amount_kobo, duration_days, start_date, end_date,
     status, grace_days_total, grace_days_used, withdrawal_policy, withdrawal_terms, terms_version)
  select '${PLAN}', '${A}', id, 'Withdrawal test', 1000, 5, current_date, current_date + 4,
         'completed', 2, 0, withdrawal_policy, withdrawal_terms, '2026-11'
    from public.savings_products where code = 'starter'
  on conflict (id) do update set status = 'completed';

  insert into public.user_bank_accounts
    (id, user_id, bank_code, bank_name, account_name, account_last4, recipient_code, status)
  values ('${BANK}', '${A}', '058', 'GTBank', 'Alice Test', '0001', 'RCP-test', 'active')
  on conflict (id) do update set status = 'active';

  insert into public.withdrawal_requests
    (id, reference, user_id, plan_id, bank_account_id, amount_kobo, status)
  values ('${WITHDRAWAL}', 'KD-WD-TEST-1', '${A}', '${PLAN}', '${BANK}', 50000, 'requested')
  on conflict (id) do update set status = 'requested', decided_by = null, decided_at = null,
    decision_reason = null, provider_reference = null, ledger_transaction_id = null, paid_at = null;

  insert into public.admin_user_roles (user_id, role_id)
  select '${FINANCE}', id from public.admin_roles where key = 'finance_admin' on conflict do nothing;
`;

const unauthorised = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.decide_withdrawal('${WITHDRAWAL}', 'approve', 'Savings verified for payout');
  rollback;`);
check(
  "a non-finance officer cannot decide a withdrawal",
  unauthorised.ok === false && /42501/.test(unauthorised.error ?? ""),
  unauthorised.error ?? "",
);

const shortReason = await sql(`begin; ${setup}
  ${asUser(FINANCE)}
  select public.decide_withdrawal('${WITHDRAWAL}', 'approve', 'ok');
  rollback;`);
check(
  "a decision requires a reason of at least ten characters",
  shortReason.ok === false && /22023/.test(shortReason.error ?? ""),
  shortReason.error ?? "",
);

const approved = await sql(`begin; ${setup}
  ${asUser(FINANCE)}
  select public.decide_withdrawal('${WITHDRAWAL}', 'approve', 'Savings verified for payout');
  reset role;
  select status, decision_reason from public.withdrawal_requests where id = '${WITHDRAWAL}';
  rollback;`);
check(
  "finance can approve a withdrawal with a reason",
  approved.ok && row(approved).status === "approved" &&
    row(approved).decision_reason === "Savings verified for payout",
  approved.error ?? JSON.stringify(row(approved)),
);

const paid = await sql(`begin; ${setup}
  ${asUser(FINANCE)}
  select public.decide_withdrawal('${WITHDRAWAL}', 'approve', 'Savings verified for payout');
  reset role;
  select public.mark_withdrawal_paid('${WITHDRAWAL}', 'TRF-WD-TEST');
  create temp table _after on commit drop as
    select status, provider_reference, ledger_transaction_id as tx
      from public.withdrawal_requests where id = '${WITHDRAWAL}';
  select (select status from _after) as status,
         (select provider_reference from _after) as reference,
         (select count(*)::int from public.ledger_entries where transaction_id = (select tx from _after)) as entries,
         (select sum(case when direction='debit' then amount_kobo else -amount_kobo end)
            from public.ledger_entries where transaction_id = (select tx from _after)) as balance;
  rollback;`);
check(
  "recording the payout posts a balanced ledger transaction",
  paid.ok && row(paid).status === "paid" && row(paid).reference === "TRF-WD-TEST" &&
    Number(row(paid).entries) === 2 && Number(row(paid).balance) === 0,
  paid.error ?? JSON.stringify(row(paid)),
);

const rejected = await sql(`begin; ${setup}
  ${asUser(FINANCE)}
  select public.decide_withdrawal('${WITHDRAWAL}', 'reject', 'Payout details could not be verified');
  reset role;
  select public.mark_withdrawal_paid('${WITHDRAWAL}', 'TRF-NOPE');
  rollback;`);
check(
  "a rejected withdrawal cannot be paid",
  rejected.ok === false && /approved/.test(rejected.error ?? ""),
  rejected.error ?? "",
);

const serviceOnly = await sql(`begin; ${setup}
  ${asUser(FINANCE)}
  select public.mark_withdrawal_paid('${WITHDRAWAL}', 'TRF-NOPE');
  rollback;`);
check(
  "a signed-in user cannot call the payout function directly",
  serviceOnly.ok === false && /42501/.test(serviceOnly.error ?? ""),
  serviceOnly.error ?? "",
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
