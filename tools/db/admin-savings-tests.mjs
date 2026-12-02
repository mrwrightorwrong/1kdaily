/**
 * Staff savings oversight. Every case rolls back.
 * Run: node tools/db/admin-savings-tests.mjs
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
const ALICE = "alice.tests@1kdaily.test";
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
  select * from public.admin_savings_overview(null, null, false, 10);
  rollback;`);
check(
  "a customer without savings:read cannot read the portfolio",
  !denied.ok && /42501/.test(denied.error ?? ""),
  denied.error ?? "",
);

const totalsDenied = await sql(`begin;
  ${asUser(A)}
  select * from public.admin_savings_totals();
  rollback;`);
check(
  "a customer cannot read portfolio totals",
  !totalsDenied.ok && /42501/.test(totalsDenied.error ?? ""),
  totalsDenied.error ?? "",
);

const overview = await sql(`begin;
  ${asUser(OPS)}
  select * from public.admin_savings_overview(null, null, false, 200);
  rollback;`);
check(
  "staff can list plans with customer, amounts and day counts",
  overview.ok && overview.rows.length > 0 &&
    row(overview).plan_id && row(overview).email && row(overview).paid_kobo !== undefined &&
    row(overview).due_kobo !== undefined,
  overview.error ?? JSON.stringify(row(overview)),
);

const active = await sql(`begin;
  ${asUser(OPS)}
  select * from public.admin_savings_overview(null, 'active', false, 200);
  rollback;`);
check(
  "the status filter returns only active plans",
  active.ok && active.rows.length > 0 && active.rows.every((p) => p.status === "active"),
  active.error ?? JSON.stringify(active.rows.map((p) => p.status)),
);

const attention = await sql(`begin;
  update public.savings_plan_days d
     set status = 'missed'
   where d.id = (
     select d2.id
       from public.savings_plan_days d2
       join public.savings_plans p2 on p2.id = d2.plan_id
      where p2.status = 'active' and d2.status = 'scheduled'
      limit 1
   );
  ${asUser(OPS)}
  select * from public.admin_savings_overview(null, null, true, 200);
  rollback;`);
check(
  "the attention filter returns only live plans that are behind or on grace",
  attention.ok && attention.rows.length > 0 &&
    attention.rows.every(
      (p) =>
        ["active", "paused", "suspended"].includes(p.status) &&
        (Number(p.missed_days) + Number(p.grace_days) > 0 || BigInt(p.paid_kobo) < BigInt(p.due_kobo)),
    ),
  attention.error ?? JSON.stringify(attention.rows.map((p) => [p.status, p.missed_days, p.grace_days])),
);

const searched = await sql(`begin;
  ${asUser(OPS)}
  select * from public.admin_savings_overview('${ALICE}', null, false, 200);
  rollback;`);
check(
  "search finds plans by customer email",
  searched.ok && searched.rows.length > 0 && searched.rows.every((p) => p.email === ALICE),
  searched.error ?? JSON.stringify(searched.rows.map((p) => p.email)),
);

const reconciled = await sql(`begin;
  ${asUser(OPS)}
  create temp table _plans on commit drop as
    select * from public.admin_savings_overview(null, null, false, 200);
  create temp table _totals on commit drop as
    select * from public.admin_savings_totals();
  select (select count(*)::int from _plans) as listed,
         (select plans from _totals)::int as total_plans,
         (select coalesce(sum(paid_kobo), 0) from _plans) as listed_paid,
         (select paid_kobo from _totals) as total_paid,
         (select coalesce(sum(due_kobo), 0) from _plans) as listed_due,
         (select due_kobo from _totals) as total_due,
         (select count(*) from _plans
           where status in ('active', 'paused', 'suspended')
             and paid_kobo < due_kobo)::int as listed_behind,
         (select behind_plans from _totals)::int as total_behind;
  rollback;`);
check(
  "totals equal the sum of the listed plans",
  reconciled.ok &&
    Number(row(reconciled).listed) === Number(row(reconciled).total_plans) &&
    String(row(reconciled).listed_paid) === String(row(reconciled).total_paid) &&
    String(row(reconciled).listed_due) === String(row(reconciled).total_due) &&
    Number(row(reconciled).listed_behind) === Number(row(reconciled).total_behind),
  reconciled.error ?? JSON.stringify(row(reconciled)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
