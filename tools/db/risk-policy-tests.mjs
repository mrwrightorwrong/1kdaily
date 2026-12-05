/**
 * Risk policy publishing and flag computation. Every case rolls back.
 * Run: node tools/db/risk-policy-tests.mjs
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
const SUPER = "dc1987f0-423a-47c8-9708-f501aa63ac04";
const claims = (id) => JSON.stringify({ sub: id, role: "authenticated", aud: "authenticated" });

const CONFIG = JSON.stringify({
  overdueWarningDays: 7,
  overdueCriticalDays: 30,
  savingsShortfallWarningPercent: 10,
  savingsShortfallCriticalPercent: 25,
  kycStaleDays: 7,
  guarantorStaleDays: 7,
  collateralStaleDays: 7,
});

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

const seeded = await sql(`begin;
  select version, is_active from public.risk_policies where is_active;
  rollback;`);
check(
  "a starting risk policy is active",
  seeded.ok && row(seeded).version === "2026-12" && row(seeded).is_active === true,
  seeded.error ?? JSON.stringify(row(seeded)),
);

const denied = await sql(`begin;
  ${asUser(OPS)}
  select public.admin_publish_risk_policy('2099-02', '${CONFIG}', 'Testing a risk policy publish');
  rollback;`);
check(
  "staff without config:write cannot publish a risk policy",
  !denied.ok && /42501/.test(denied.error ?? ""),
  denied.error ?? "",
);

const shortReason = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_risk_policy('2099-02', '${CONFIG}', 'short');
  rollback;`);
check(
  "a risk policy change needs a reason of at least ten characters",
  !shortReason.ok && /22023/.test(shortReason.error ?? ""),
  shortReason.error ?? "",
);

const badThreshold = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_risk_policy(
    '2099-02',
    '{"overdueWarningDays":30,"overdueCriticalDays":7,"savingsShortfallWarningPercent":10,"savingsShortfallCriticalPercent":25,"kycStaleDays":7,"guarantorStaleDays":7,"collateralStaleDays":7}'::jsonb,
    'Testing inverted overdue thresholds'
  );
  rollback;`);
check(
  "critical thresholds cannot be below warning thresholds",
  !badThreshold.ok && /22023/.test(badThreshold.error ?? ""),
  badThreshold.error ?? "",
);

const duplicate = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_risk_policy('2026-12', '${CONFIG}', 'Testing a duplicate risk version');
  rollback;`);
check(
  "an existing risk policy version cannot be reused",
  !duplicate.ok && /23505/.test(duplicate.error ?? ""),
  duplicate.error ?? "",
);

const published = await sql(`begin;
  create temp table _before on commit drop as
    select config from public.risk_policies where version = '2026-12';
  ${asUser(SUPER)}
  select public.admin_publish_risk_policy('2099-02', '${CONFIG}', 'Testing a risk policy publish');
  reset role;
  select (select is_active from public.risk_policies where version = '2026-12') as old_active,
         (select is_active from public.risk_policies where version = '2099-02') as new_active,
         (select config from public.risk_policies where version = '2026-12') = (select config from _before) as old_unchanged,
         (select count(*)::int from public.audit_logs
           where action = 'config.risk_policy_published' and entity_id = '2099-02') as audits;
  rollback;`);
check(
  "publishing activates the new risk version and preserves history",
  published.ok && row(published).old_active === false && row(published).new_active === true &&
    row(published).old_unchanged === true && Number(row(published).audits) >= 1,
  published.error ?? JSON.stringify(row(published)),
);

const flagsDenied = await sql(`begin;
  ${asUser(A)}
  select * from public.admin_risk_flags();
  rollback;`);
check(
  "a customer cannot read policy flags",
  !flagsDenied.ok && /42501/.test(flagsDenied.error ?? ""),
  flagsDenied.error ?? "",
);

const flags = await sql(`begin;
  ${asUser(OPS)}
  select * from public.admin_risk_flags();
  rollback;`);
check(
  "staff see flags computed from the active policy",
  flags.ok && row(flags).policy_version === "2026-12" &&
    Number(row(flags).savings_critical) >= 1 &&
    Number(row(flags).kyc_stale) >= 0,
  flags.error ?? JSON.stringify(row(flags)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
