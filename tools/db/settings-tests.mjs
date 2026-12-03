/**
 * Eligibility policy publishing. Every case runs in a rolled-back transaction.
 * Run: node tools/db/settings-tests.mjs
 */
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.migrate.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const REF = env.SUPABASE_PROJECT_REF;
const OPS = "cad707b1-c669-4b81-8f72-836f99843420";
const SUPER = "dc1987f0-423a-47c8-9708-f501aa63ac04";
const claims = (id) => JSON.stringify({ sub: id, role: "authenticated", aud: "authenticated" });

const CONFIG = JSON.stringify({
  maxMultiplier: 3,
  minSavingsKobo: 10000000,
  minTenureDays: 30,
  minConsistencyPercent: 60,
  maxDtiPercent: 33,
  maxTenorMonths: 6,
  maxLoanKobo: 50000000,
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

const denied = await sql(`begin;
  ${asUser(OPS)}
  select public.admin_publish_eligibility_policy('2099-01', '${CONFIG}', 'Testing a policy publish');
  rollback;`);
check(
  "staff without config:write cannot publish a policy",
  !denied.ok && /42501/.test(denied.error ?? ""),
  denied.error ?? "",
);

const shortReason = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_eligibility_policy('2099-01', '${CONFIG}', 'short');
  rollback;`);
check(
  "a policy change needs a reason of at least ten characters",
  !shortReason.ok && /22023/.test(shortReason.error ?? ""),
  shortReason.error ?? "",
);

const invalid = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_eligibility_policy(
    '2099-01',
    '{"maxMultiplier":99,"minSavingsKobo":10000000,"minTenureDays":30,"minConsistencyPercent":60,"maxDtiPercent":33,"maxTenorMonths":6,"maxLoanKobo":50000000}'::jsonb,
    'Testing an invalid multiplier'
  );
  rollback;`);
check(
  "an out-of-range multiplier is refused",
  !invalid.ok && /22023/.test(invalid.error ?? ""),
  invalid.error ?? "",
);

const duplicate = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_eligibility_policy('2026-11', '${CONFIG}', 'Testing a duplicate version');
  rollback;`);
check(
  "an existing version cannot be reused",
  !duplicate.ok && /23505/.test(duplicate.error ?? ""),
  duplicate.error ?? "",
);

const published = await sql(`begin;
  create temp table _before on commit drop as
    select config from public.eligibility_policies where version = '2026-11';
  ${asUser(SUPER)}
  select public.admin_publish_eligibility_policy('2099-01', '${CONFIG}', 'Testing a policy publish');
  reset role;
  select (select is_active from public.eligibility_policies where version = '2026-11') as old_active,
         (select is_active from public.eligibility_policies where version = '2099-01') as new_active,
         (select config from public.eligibility_policies where version = '2026-11') = (select config from _before) as old_unchanged,
         (select count(*)::int from public.audit_logs
           where action = 'config.eligibility_policy_published' and entity_id = '2099-01') as audits;
  rollback;`);
check(
  "publishing activates the new version, retires the old one and preserves history",
  published.ok && row(published).old_active === false && row(published).new_active === true &&
    row(published).old_unchanged === true && Number(row(published).audits) >= 1,
  published.error ?? JSON.stringify(row(published)),
);

const badVersion = await sql(`begin;
  ${asUser(SUPER)}
  select public.admin_publish_eligibility_policy('not a version', '${CONFIG}', 'Testing a bad version label');
  rollback;`);
check(
  "a malformed version label is refused",
  !badVersion.ok && /22023/.test(badVersion.error ?? ""),
  badVersion.error ?? "",
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
