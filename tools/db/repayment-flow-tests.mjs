/**
 * Phase 9 — customer repayment intents against the real database.
 * Every case runs inside a transaction that is rolled back.
 * Run: node tools/db/repayment-flow-tests.mjs
 */
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.migrate.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

const REF = env.SUPABASE_PROJECT_REF;
const claims = (id) => JSON.stringify({ sub: id, role: "authenticated", aud: "authenticated" });
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const APPROVER = "44444444-4444-4444-4444-444444444444";
const DISBURSER = "33333333-3333-3333-3333-333333333333";
const APP = "eeeeeeee-0000-4000-8000-000000000002";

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
  try {
    payload = JSON.parse(text);
  } catch {
    payload = text;
  }
  return { ok: r.ok, rows: Array.isArray(payload) ? payload : [], error: r.ok ? null : text };
}

const asUser = (id) => `
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(id)}', true);
`;

// A disbursed two-instalment loan, identical shape to the Phase 7 fixture.
const setup = `
  delete from public.loan_repayment_intents where application_id = '${APP}';
  delete from public.loan_repayments where application_id = '${APP}';
  delete from public.loan_repayment_schedules where application_id = '${APP}';

  insert into public.loan_applications (id, reference, user_id, product_id, requested_amount_kobo, tenor_months, status)
  select '${APP}', 'KD-RPY-TEST', '${A}', id, 2000000, 2, 'submitted'
    from public.loan_products where code='standard'
  on conflict (id) do update set status='submitted', disbursed_at=null, disbursement_transaction_id=null;

  insert into public.loan_offers
    (application_id, user_id, product_snapshot, policy_version, principal_kobo, tenor_months,
     interest_rate_bps, interest_method, processing_fee_kobo, insurance_fee_kobo,
     net_disbursed_kobo, interest_kobo, total_payable_kobo, installment_kobo, schedule, expires_at)
  values ('${APP}', '${A}', '{}'::jsonb, '2026-11', 2000000, 2, 2400, 'declining_balance',
          20000, 10000, 1970000, 200000, 2200000, 1100000,
          '[{"number":1,"principal":"1000000","interest":"100000","total":"1100000","outstanding":"1000000"},
            {"number":2,"principal":"1000000","interest":"100000","total":"1100000","outstanding":"0"}]'::jsonb,
          now() + interval '7 days')
  on conflict (application_id) do update set accepted_at=null, schedule=excluded.schedule,
                                             expires_at=excluded.expires_at;

  insert into public.admin_user_roles (user_id, role_id)
  select '${APPROVER}', id from public.admin_roles where key='loan_officer' on conflict do nothing;
  insert into public.admin_user_roles (user_id, role_id)
  select '${DISBURSER}', id from public.admin_roles where key='finance_admin' on conflict do nothing;

  ${asUser(APPROVER)}
  select public.decide_loan_application('${APP}', 'approve', 'Affordability verified for repayment flow');
  reset role;
  ${asUser(DISBURSER)}
  select public.disburse_loan('${APP}', 'TRF-P9-1');
  reset role;
`;

const open = await sql(`begin; ${setup}
  ${asUser(A)}
  select * from public.initiate_repayment('${APP}', 550000, 'p9-open');
  reset role;
  select status, (reference like 'KD-RPY-%') as formatted, amount_kobo
    from public.loan_repayment_intents where application_id = '${APP}';
  rollback;`);
check(
  "the borrower can open a repayment intent on a disbursed loan",
  open.ok && row(open).status === "initiated" && row(open).formatted === true &&
    Number(row(open).amount_kobo) === 550000,
  open.error ?? JSON.stringify(row(open)),
);

const stranger = await sql(`begin; ${setup}
  ${asUser(B)}
  select public.initiate_repayment('${APP}', 550000, 'p9-stranger');
  rollback;`);
check(
  "another customer cannot start a repayment on this loan",
  !stranger.ok && /P0002/.test(stranger.error ?? ""),
  stranger.error ?? "",
);

const tooMuch = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.initiate_repayment('${APP}', 3000000, 'p9-over');
  rollback;`);
check(
  "an amount above the outstanding balance is refused",
  !tooMuch.ok && /22023/.test(tooMuch.error ?? ""),
  tooMuch.error ?? "",
);

const replay = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _first on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-idem');
  select (select intent_id from _first) =
         (select intent_id from public.initiate_repayment('${APP}', 550000, 'p9-idem')) as same_intent,
         (select count(*)::int from public.loan_repayment_intents where application_id = '${APP}') as intents;
  rollback;`);
check(
  "repeating an idempotency key reuses the same intent",
  replay.ok && row(replay).same_intent === true && Number(row(replay).intents) === 1,
  replay.error ?? JSON.stringify(row(replay)),
);

const mismatch = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _m on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-mismatch');
  reset role;
  select public.confirm_repayment((select intent_id from _m), 'PAY-MISMATCH', 600000, 'card', now());
  rollback;`);
check(
  "a paid amount that differs from the intent is refused",
  !mismatch.ok && /22023/.test(mismatch.error ?? ""),
  mismatch.error ?? "",
);

const clientConfirm = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _c on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-client');
  select public.confirm_repayment((select intent_id from _c), 'PAY-CLIENT', 550000, 'card', now());
  rollback;`);
check(
  "a customer cannot confirm their own repayment",
  !clientConfirm.ok && /42501/.test(clientConfirm.error ?? ""),
  clientConfirm.error ?? "",
);

const confirmed = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _ok on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-ok');
  reset role;
  select public.confirm_repayment((select intent_id from _ok), 'PAY-OK', 550000, 'card', now());
  select public.confirm_repayment((select intent_id from _ok), 'PAY-OK', 550000, 'card', now());
  create temp table _after on commit drop as
    select status, provider_reference, loan_repayment_id is not null as linked
      from public.loan_repayment_intents where id = (select intent_id from _ok);
  select (select status from _after) as status,
         (select linked from _after) as linked,
         (select count(*)::int from public.loan_repayments where application_id = '${APP}') as repayments,
         (select count(*)::int from public.ledger_transactions where reference = 'REPAY-PAY-OK') as ledgers,
         (select paid_kobo from public.loan_repayment_schedules
           where application_id = '${APP}' and installment_number = 1) as paid,
         (select status from public.loan_repayment_schedules
           where application_id = '${APP}' and installment_number = 1) as installment_status,
         (select count(*)::int from public.audit_logs
           where action = 'repayment.confirmed' and entity_id = '${APP}') as audits;
  rollback;`);
check(
  "server verification confirms the intent and links the repayment",
  confirmed.ok && row(confirmed).status === "confirmed" && row(confirmed).linked === true,
  confirmed.error ?? JSON.stringify(row(confirmed)),
);
check(
  "confirming twice does not duplicate the ledger or the repayment",
  Number(row(confirmed).repayments) === 1 && Number(row(confirmed).ledgers) === 1,
  JSON.stringify(row(confirmed)),
);
check(
  "confirmation allocates to the first instalment and is audited",
  Number(row(confirmed).paid) === 550000 && row(confirmed).installment_status === "partially_paid" &&
    Number(row(confirmed).audits) === 1,
  JSON.stringify(row(confirmed)),
);

const failed = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _f on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-fail');
  reset role;
  select public.fail_repayment((select intent_id from _f), 'initialize_failed');
  select public.confirm_repayment((select intent_id from _f), 'PAY-FAIL', 550000, 'card', now());
  rollback;`);
check(
  "a failed intent cannot later be confirmed",
  !failed.ok && /22023/.test(failed.error ?? ""),
  failed.error ?? "",
);

const settled = await sql(`begin; ${setup}
  ${asUser(A)}
  create temp table _a on commit drop as
    select * from public.initiate_repayment('${APP}', 550000, 'p9-a');
  create temp table _b on commit drop as
    select * from public.initiate_repayment('${APP}', 1650000, 'p9-b');
  reset role;
  select public.confirm_repayment((select intent_id from _a), 'PAY-A', 550000, 'card', now());
  select public.confirm_repayment((select intent_id from _b), 'PAY-B', 1650000, 'card', now());
  select public.confirm_repayment((select intent_id from _b), 'PAY-B', 1650000, 'card', now());
  select
    (select status from public.loan_applications where id = '${APP}') as app_status,
    (select count(*)::int from public.loan_repayment_schedules
      where application_id = '${APP}' and status <> 'paid') as open_rows,
    (select count(*)::int from public.loan_repayments where application_id = '${APP}') as repayments,
    (select count(*)::int from public.notifications
      where user_id = '${A}' and kind = 'loan.closed') as notices;
  rollback;`);
check(
  "paying the balance closes the loan and notifies the borrower",
  settled.ok && row(settled).app_status === "closed" && Number(row(settled).open_rows) === 0 &&
    Number(row(settled).notices) === 1,
  settled.error ?? JSON.stringify(row(settled)),
);
check(
  "the closing replay does not create a third repayment",
  Number(row(settled).repayments) === 2,
  JSON.stringify(row(settled)),
);

const isolation = await sql(`begin; ${setup}
  ${asUser(A)}
  select * from public.initiate_repayment('${APP}', 550000, 'p9-iso');
  ${asUser(B)}
  select (select count(*)::int from public.loan_repayment_intents
           where application_id = '${APP}') as visible_intents,
         (select count(*)::int from public.loan_repayments
           where application_id = '${APP}') as visible_repayments;
  rollback;`);
check(
  "another customer cannot see the borrower's intents or repayments",
  isolation.ok && Number(row(isolation).visible_intents) === 0 &&
    Number(row(isolation).visible_repayments) === 0,
  isolation.error ?? JSON.stringify(row(isolation)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
