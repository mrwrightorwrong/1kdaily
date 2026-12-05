/**
 * Staff customer directory and account status changes. Every case rolls back.
 * Run: node tools/db/admin-users-tests.mjs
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
const OPS = "cad707b1-c669-4b81-8f72-836f99843420";
const SUPER = "dc1987f0-423a-47c8-9708-f501aa63ac04";
const EMAIL_A = "alice.tests@1kdaily.test";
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
  update public.user_profiles set status = 'active' where id in ('${A}', '${B}', '${OPS}');
`;

const unauthorised = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.admin_set_user_status('${B}', 'suspended', 'Repeated chargeback attempts');
  rollback;`);
check(
  "a customer without users:manage cannot change a status",
  !unauthorised.ok && /42501/.test(unauthorised.error ?? ""),
  unauthorised.error ?? "",
);

const shortReason = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select public.admin_set_user_status('${A}', 'suspended', 'fraud');
  rollback;`);
check(
  "a status change needs a reason of at least ten characters",
  !shortReason.ok && /22023/.test(shortReason.error ?? ""),
  shortReason.error ?? "",
);

const suspended = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select public.admin_set_user_status('${A}', 'suspended', 'Repeated chargeback attempts');
  reset role;
  select (select status from public.user_profiles where id = '${A}') as status,
         (select count(*)::int from public.audit_logs
           where action = 'user.status_changed' and entity_id = '${A}'
             and after_state->>'status' = 'suspended') as audits;
  rollback;`);
check(
  "operations can suspend an account and the change is audited",
  suspended.ok && row(suspended).status === "suspended" && Number(row(suspended).audits) >= 1,
  suspended.error ?? JSON.stringify(row(suspended)),
);

const reinstated = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select public.admin_set_user_status('${A}', 'suspended', 'Repeated chargeback attempts');
  select public.admin_set_user_status('${A}', 'active', 'Appeal upheld after review');
  reset role;
  select status from public.user_profiles where id = '${A}';
  rollback;`);
check(
  "a suspended account can be reinstated with a fresh reason",
  reinstated.ok && row(reinstated).status === "active",
  reinstated.error ?? JSON.stringify(row(reinstated)),
);

const self = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select public.admin_set_user_status('${OPS}', 'suspended', 'Testing self suspension');
  rollback;`);
check(
  "staff cannot change their own account status",
  !self.ok && /own account/.test(self.error ?? ""),
  self.error ?? "",
);

const hidden = await sql(`begin; ${setup}
  ${asUser(A)}
  select * from public.admin_list_users('${EMAIL_A}', null, 10);
  rollback;`);
check(
  "a customer without users:read cannot read the directory",
  !hidden.ok && /42501/.test(hidden.error ?? ""),
  hidden.error ?? "",
);

const directory = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select email, first_name, status from public.admin_list_users('${EMAIL_A}', null, 10);
  rollback;`);
check(
  "staff can find an account by email and see its status",
  directory.ok && row(directory).email === EMAIL_A && row(directory).status === "active",
  directory.error ?? JSON.stringify(row(directory)),
);

const filtered = await sql(`begin; ${setup}
  select count(*)::int as active_only from public.admin_list_users(null, 'active', 100);
  rollback;`);
check(
  "the status filter only returns matching accounts",
  filtered.ok && Number(row(filtered).active_only) >= 2,
  filtered.error ?? JSON.stringify(row(filtered)),
);

const staffProtected = await sql(`begin; ${setup}
  ${asUser(OPS)}
  select public.admin_set_user_status('${SUPER}', 'suspended', 'Testing staff account protection');
  rollback;`);
check(
  "operations cannot suspend another staff account",
  !staffProtected.ok && /42501/.test(staffProtected.error ?? ""),
  staffProtected.error ?? "",
);

const superCan = await sql(`begin; ${setup}
  ${asUser(SUPER)}
  select public.admin_set_user_status('${OPS}', 'suspended', 'Super admin testing staff suspension');
  reset role;
  select status from public.user_profiles where id = '${OPS}';
  rollback;`);
check(
  "a super admin can still suspend a staff account",
  superCan.ok && row(superCan).status === "suspended",
  superCan.error ?? JSON.stringify(row(superCan)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
