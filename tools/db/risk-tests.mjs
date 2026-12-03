/**
 * Risk indicators. Every case runs in a rolled-back transaction.
 * Run: node tools/db/risk-tests.mjs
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
const OPS = "cad707b1-c669-4b81-8f72-836f99843420";
const APP = "99999999-9999-4999-8999-999999999999";
const PRODUCT = "8457149d-2586-4927-8128-b43a9dac1b14";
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

const denied = await sql(`begin;
  ${asUser(A)}
  select * from public.admin_risk_snapshot();
  rollback;`);
check(
  "a customer without loans:read cannot read risk indicators",
  !denied.ok && /42501/.test(denied.error ?? ""),
  denied.error ?? "",
);

const deniedRows = await sql(`begin;
  ${asUser(A)}
  select * from public.admin_risk_overdue(20);
  rollback;`);
check(
  "a customer cannot read the overdue queue",
  !deniedRows.ok && /42501/.test(deniedRows.error ?? ""),
  deniedRows.error ?? "",
);

const fixture = `
  insert into public.loan_applications
    (id, reference, user_id, product_id, requested_amount_kobo, tenor_months, purpose, status)
  values
    ('${APP}', 'KD-RISK-TEST-1', '${A}', '${PRODUCT}', 5000000, 3, 'Risk test', 'disbursed');

  insert into public.loan_repayment_schedules
    (application_id, user_id, installment_number, due_date, principal_kobo, interest_kobo,
     total_kobo, status, paid_kobo)
  values
    ('${APP}', '${A}', 1, current_date - 5, 8000, 2000, 10000, 'overdue', 2000);
`;

const snapshot = await sql(`begin; ${fixture}
  ${asUser(OPS)}
  select overdue_installments, overdue_amount_kobo, overdue_applications,
         savings_behind_plans, savings_shortfall_kobo
    from public.admin_risk_snapshot();
  rollback;`);
check(
  "the snapshot counts the overdue installment and its unpaid amount",
  snapshot.ok && Number(row(snapshot).overdue_installments) === 1 &&
    Number(row(snapshot).overdue_amount_kobo) === 8000 &&
    Number(row(snapshot).overdue_applications) === 1,
  snapshot.error ?? JSON.stringify(row(snapshot)),
);

const overdue = await sql(`begin; ${fixture}
  ${asUser(OPS)}
  select reference, email, due_date, days_overdue, amount_kobo
    from public.admin_risk_overdue(20);
  rollback;`);
check(
  "the overdue queue returns the customer and the exact unpaid amount",
  overdue.ok && row(overdue).reference === "KD-RISK-TEST-1" &&
    row(overdue).email === "alice.tests@1kdaily.test" &&
    Number(row(overdue).days_overdue) === 5 &&
    Number(row(overdue).amount_kobo) === 8000,
  overdue.error ?? JSON.stringify(row(overdue)),
);

const savings = await sql(`begin;
  ${asUser(OPS)}
  select savings_behind_plans, savings_shortfall_kobo from public.admin_risk_snapshot();
  rollback;`);
check(
  "savings exposure is computed from live plan days",
  savings.ok && Number(row(savings).savings_behind_plans) >= 0 &&
    Number(row(savings).savings_shortfall_kobo) >= 0,
  savings.error ?? JSON.stringify(row(savings)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
