/**
 * Phase 9 reminders — due-date notifications against the real database.
 * Each case is a transaction that is rolled back.
 * Run: node tools/db/reminder-tests.mjs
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
const B = "22222222-2222-2222-2222-222222222222";
const APP = "ffffffff-0000-4000-8000-000000000003";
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
  try {
    payload = JSON.parse(text);
  } catch {
    payload = text;
  }
  return { ok: r.ok, rows: Array.isArray(payload) ? payload : [], error: r.ok ? null : text };
}

const setup = `
  delete from public.repayment_reminders where user_id in ('${A}', '${B}');
  delete from public.notifications where user_id in ('${A}', '${B}') and kind like 'repayment.%';
  delete from public.loan_repayment_schedules where application_id = '${APP}';

  insert into public.loan_applications (id, reference, user_id, product_id, requested_amount_kobo, tenor_months, status)
  select '${APP}', 'KD-REM-TEST', '${A}', id, 500000, 3, 'disbursed'
    from public.loan_products where code='standard'
  on conflict (id) do update set status='disbursed';

  insert into public.loan_repayment_schedules
    (application_id, user_id, installment_number, due_date, principal_kobo, interest_kobo, total_kobo, status)
  values
    ('${APP}', '${A}', 1, current_date - 3, 100000, 10000, 110000, 'overdue'),
    ('${APP}', '${A}', 2, current_date,     100000, 10000, 110000, 'due'),
    ('${APP}', '${A}', 3, current_date + 2, 100000, 10000, 110000, 'upcoming'),
    ('${APP}', '${A}', 4, current_date,     100000, 10000, 110000, 'paid');
`;

const dispatched = await sql(`begin; ${setup}
  create temp table _first on commit drop as
    select public.dispatch_repayment_reminders(current_date) as notified;
  select (select notified from _first) as notified,
         (select public.dispatch_repayment_reminders(current_date)) as replay,
         (select count(*)::int from public.repayment_reminders where user_id = '${A}') as reminders,
         (select count(*)::int from public.notifications
           where user_id = '${A}' and kind like 'repayment.%') as notices;
  rollback;`);
check(
  "due, overdue and upcoming instalments each produce one reminder",
  dispatched.ok && Number(row(dispatched).notified) === 3,
  dispatched.error ?? JSON.stringify(row(dispatched)),
);
check(
  "a rerun on the same day produces nothing new",
  Number(row(dispatched).replay) === 0 && Number(row(dispatched).reminders) === 3 &&
    Number(row(dispatched).notices) === 3,
  JSON.stringify(row(dispatched)),
);

const kinds = await sql(`begin; ${setup}
  select public.dispatch_repayment_reminders(current_date);
  select string_agg(kind, ',' order by kind) as kinds from public.repayment_reminders where user_id = '${A}';
  rollback;`);
check(
  "reminder kinds reflect the due date",
  kinds.ok && row(kinds).kinds === "due_soon,due_today,overdue",
  kinds.error ?? JSON.stringify(row(kinds)),
);

const guard = await sql(`begin; ${setup}
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(A)}', true);
  select public.dispatch_repayment_reminders(current_date);
  rollback;`);
check(
  "a customer cannot dispatch reminders",
  !guard.ok && /42501/.test(guard.error ?? ""),
  guard.error ?? "",
);

const isolation = await sql(`begin; ${setup}
  select public.dispatch_repayment_reminders(current_date);
  set local role authenticated;
  select set_config('request.jwt.claims', '${claims(B)}', true);
  select count(*)::int as visible from public.repayment_reminders;
  rollback;`);
check(
  "another customer cannot see the borrower's reminders",
  isolation.ok && Number(row(isolation).visible) === 0,
  isolation.error ?? JSON.stringify(row(isolation)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
