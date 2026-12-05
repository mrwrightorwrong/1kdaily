/**
 * Hardening — zero-value ledger lines and messaging RLS.
 * Each case is a transaction that is rolled back.
 * Run: node tools/db/hardening-tests.mjs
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
const DISBURSER = "33333333-3333-3333-3333-333333333333";
const APP = "aaaaaaaa-0000-4000-8000-000000000099";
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

const zeroLine = await sql(`begin;
  create temp table _tx on commit drop as
    select app.post_transaction(
      'HARD-ZERO-1', 'repayment', 'Zero-line probe',
      '[{"account_code":"1000","direction":"debit","amount_kobo":10000},
        {"account_code":"1200","direction":"credit","amount_kobo":10000},
        {"account_code":"4000","direction":"credit","amount_kobo":0}]'::jsonb) as tx;
  select (select count(*)::int from public.ledger_entries where transaction_id=(select tx from _tx)) as entries,
         (select sum(case when direction='debit' then amount_kobo else -amount_kobo end)
            from public.ledger_entries where transaction_id=(select tx from _tx)) as balance;
  rollback;`);
check(
  "a zero-value line is omitted instead of aborting the transaction",
  zeroLine.ok && Number(row(zeroLine).entries) === 2 && Number(row(zeroLine).balance) === 0,
  zeroLine.error ?? JSON.stringify(row(zeroLine)),
);

const allZero = await sql(`begin;
  select app.post_transaction(
    'HARD-ZERO-2', 'repayment', 'All zero probe',
    '[{"account_code":"1000","direction":"debit","amount_kobo":0},
      {"account_code":"1200","direction":"credit","amount_kobo":0}]'::jsonb);
  rollback;`);
check(
  "a transaction made only of zero lines is refused",
  !allZero.ok && /22023/.test(allZero.error ?? ""),
  allZero.error ?? "",
);

const negative = await sql(`begin;
  select app.post_transaction(
    'HARD-NEG', 'repayment', 'Negative probe',
    '[{"account_code":"1000","direction":"debit","amount_kobo":-1},
      {"account_code":"1200","direction":"credit","amount_kobo":1}]'::jsonb);
  rollback;`);
check(
  "a negative line is refused",
  !negative.ok && /22023/.test(negative.error ?? ""),
  negative.error ?? "",
);

const feeFree = await sql(`begin;
  insert into public.loan_applications (id, reference, user_id, product_id, requested_amount_kobo, tenor_months, status)
  select '${APP}', 'KD-HARD-1', '${A}', id, 100000, 1, 'approved'
    from public.loan_products where code='standard'
  on conflict (id) do update set status='approved', disbursed_at=null, disbursement_transaction_id=null;

  insert into public.loan_offers
    (application_id, user_id, product_snapshot, policy_version, principal_kobo, tenor_months,
     interest_rate_bps, interest_method, processing_fee_kobo, insurance_fee_kobo,
     net_disbursed_kobo, interest_kobo, total_payable_kobo, installment_kobo, schedule, expires_at)
  values ('${APP}', '${A}', '{}'::jsonb, '2026-11', 100000, 1, 0, 'declining_balance',
          0, 0, 100000, 0, 100000, 100000,
          '[{"number":1,"principal":"100000","interest":"0","total":"100000","outstanding":"0"}]'::jsonb,
          now() + interval '1 day')
  on conflict (application_id) do update set processing_fee_kobo=0, insurance_fee_kobo=0,
    interest_kobo=0, principal_kobo=100000, net_disbursed_kobo=100000, schedule=excluded.schedule;

  insert into public.admin_user_roles (user_id, role_id)
  select '${DISBURSER}', id from public.admin_roles where key='finance_admin' on conflict do nothing;

  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(DISBURSER)}', true);
  select public.disburse_loan('${APP}', 'TRF-HARD-1');
  reset role;

  select (select count(*)::int from public.ledger_entries e
            where e.transaction_id = (select disbursement_transaction_id from public.loan_applications where id='${APP}')) as entries,
         (select sum(case when direction='debit' then amount_kobo else -amount_kobo end) from public.ledger_entries e
            where e.transaction_id = (select disbursement_transaction_id from public.loan_applications where id='${APP}')) as balance,
         (select count(*)::int from public.loan_repayment_schedules where application_id='${APP}') as installments;
  rollback;`);
check(
  "a fee-free loan can be disbursed with a two-line ledger entry",
  feeFree.ok && Number(row(feeFree).entries) === 2 && Number(row(feeFree).balance) === 0 &&
    Number(row(feeFree).installments) === 1,
  feeFree.error ?? JSON.stringify(row(feeFree)),
);

const interestFreeRepayment = await sql(`begin;
  insert into public.loan_applications (id, reference, user_id, product_id, requested_amount_kobo, tenor_months, status)
  select '${APP}', 'KD-HARD-2', '${A}', id, 100000, 1, 'disbursed'
    from public.loan_products where code='standard'
  on conflict (id) do update set status='disbursed';

  insert into public.loan_repayment_schedules
    (application_id, user_id, installment_number, due_date, principal_kobo, interest_kobo, total_kobo, status)
  values ('${APP}', '${A}', 1, current_date + 7, 100000, 0, 100000, 'upcoming')
  on conflict (application_id, installment_number) do update set paid_kobo=0, status='upcoming';

  select public.record_repayment('${APP}', 100000, 'RP-HARD-1');

  select (select count(*)::int from public.loan_repayments where application_id='${APP}') as repayments,
         (select count(*)::int from public.ledger_entries e
            where e.transaction_id = (select ledger_transaction_id from public.loan_repayments where application_id='${APP}')) as entries,
         (select sum(case when direction='debit' then amount_kobo else -amount_kobo end) from public.ledger_entries e
            where e.transaction_id = (select ledger_transaction_id from public.loan_repayments where application_id='${APP}')) as balance,
         (select status from public.loan_applications where id='${APP}') as status;
  rollback;`);
check(
  "an interest-free repayment posts and settles the loan",
  interestFreeRepayment.ok && Number(row(interestFreeRepayment).entries) === 2 &&
    Number(row(interestFreeRepayment).balance) === 0 && row(interestFreeRepayment).status === "closed",
  interestFreeRepayment.error ?? JSON.stringify(row(interestFreeRepayment)),
);

const rls = await sql(`select c.relname as table_name, c.relrowsecurity as rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname in ('sms_messages','sms_attempts','sms_templates','notification_deliveries')
  order by 1`);
const missing = (rls.rows ?? []).filter((entry) => entry.rls !== true).map((entry) => entry.table_name);
check(
  "messaging tables have row level security enabled",
  rls.ok && missing.length === 0,
  JSON.stringify(rls.rows ),
);

const serviceOnly = await sql(`begin;
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(A)}', true);
  select public.confirm_repayment('00000000-0000-4000-8000-000000000000', 'X', 1, 'card', now());
  rollback;`);
check(
  "a customer still cannot confirm a repayment",
  !serviceOnly.ok && /42501/.test(serviceOnly.error ?? ""),
  serviceOnly.error ?? "",
);

const supportRate = await sql(`begin;
  delete from public.support_tickets where user_id = '${A}';
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(A)}', true);
  select public.create_support_ticket('other', 'Rate limit probe 1', 'Testing the ticket rate limit one.');
  select public.create_support_ticket('other', 'Rate limit probe 2', 'Testing the ticket rate limit two.');
  select public.create_support_ticket('other', 'Rate limit probe 3', 'Testing the ticket rate limit three.');
  select public.create_support_ticket('other', 'Rate limit probe 4', 'Testing the ticket rate limit four.');
  select public.create_support_ticket('other', 'Rate limit probe 5', 'Testing the ticket rate limit five.');
  select public.create_support_ticket('other', 'Rate limit probe 6', 'Testing the ticket rate limit six.');
  rollback;`);
check(
  "a customer cannot open more than five support tickets in an hour",
  !supportRate.ok && /several tickets recently/.test(supportRate.error ?? ""),
  supportRate.error ?? "",
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
