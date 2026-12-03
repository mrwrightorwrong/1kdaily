/**
 * Staff report rows and permissions. Each case runs in a rolled-back transaction.
 * Run: node tools/db/report-tests.mjs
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
  select * from public.admin_report_savings('2026-01-01', '2026-12-31');
  rollback;`);
check(
  "a customer without reports:export cannot read a report",
  !denied.ok && /42501/.test(denied.error ?? ""),
  denied.error ?? "",
);

const savings = await sql(`begin;
  ${asUser(OPS)}
  select plan_id, email, plan_name, paid_kobo, due_kobo from public.admin_report_savings('2026-01-01', '2026-12-31');
  rollback;`);
check(
  "finance can export savings rows with customer email and amounts",
  savings.ok && savings.rows.length > 0 &&
    Boolean(row(savings).plan_id) && Boolean(row(savings).email) &&
    row(savings).paid_kobo !== undefined && row(savings).due_kobo !== undefined,
  savings.error ?? JSON.stringify(row(savings)),
);

const emptyRange = await sql(`begin;
  ${asUser(OPS)}
  select count(*)::int as n from public.admin_report_savings('2020-01-01', '2020-12-31');
  rollback;`);
check(
  "the date range excludes records outside it",
  emptyRange.ok && Number(row(emptyRange).n) === 0,
  emptyRange.error ?? JSON.stringify(row(emptyRange)),
);

const withdrawals = await sql(`begin;
  ${asUser(OPS)}
  select count(*)::int as n from public.admin_report_withdrawals('2026-01-01', '2026-12-31');
  rollback;`);
check(
  "the withdrawals report runs with its customer and plan joins",
  withdrawals.ok,
  withdrawals.error ?? "",
);

const loans = await sql(`begin;
  ${asUser(OPS)}
  select count(*)::int as n from public.admin_report_loans('2026-01-01', '2026-12-31');
  rollback;`);
check(
  "the loans report runs with its latest-offer join",
  loans.ok,
  loans.error ?? "",
);

const repayments = await sql(`begin;
  ${asUser(OPS)}
  select count(*)::int as n from public.admin_report_repayments('2026-01-01', '2026-12-31');
  rollback;`);
check(
  "the repayments report runs with its application join",
  repayments.ok,
  repayments.error ?? "",
);

const badRange = await sql(`begin;
  ${asUser(OPS)}
  select * from public.admin_report_savings('2026-12-31', '2026-01-01');
  rollback;`);
check(
  "a reversed date range is refused",
  !badRange.ok && /22023/.test(badRange.error ?? ""),
  badRange.error ?? "",
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
