/**
 * Phone verification RPCs. Each case runs in a transaction that is rolled back.
 * Run: node tools/db/phone-tests.mjs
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
const PHONE = "+2348000000001";
const HASH = "a".repeat(64);
const WRONG = "b".repeat(64);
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
  delete from public.phone_verification_codes where user_id in ('${A}', '${B}');
  delete from public.user_verifications where user_id = '${A}' and kind = 'phone';
`;

const request = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}') as id;
  reset role;
  select count(*)::int as codes from public.phone_verification_codes where user_id = '${A}';
  rollback;`);
check(
  "a code request is stored as a hash",
  request.ok && Number(row(request).codes) === 1,
  request.error ?? JSON.stringify(row(request)),
);

const invalidPhone = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('0803', '${HASH}');
  rollback;`);
check(
  "a malformed phone number is refused",
  !invalidPhone.ok && /22023/.test(invalidPhone.error ?? ""),
  invalidPhone.error ?? "",
);

const rateLimit = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  rollback;`);
check(
  "more than three codes per hour is refused",
  !rateLimit.ok && /Too many codes/.test(rateLimit.error ?? ""),
  rateLimit.error ?? "",
);

const wrongCode = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}');
  create temp table _r on commit drop as
    select public.confirm_phone_verification('${PHONE}', '${WRONG}') as result;
  reset role;
  select (select result from _r) as result,
         (select attempts from public.phone_verification_codes where user_id = '${A}') as attempts,
         (select count(*)::int from public.user_verifications where user_id = '${A}' and kind='phone') as verifications;
  rollback;`);
check(
  "a wrong code is rejected and counted",
  wrongCode.ok && row(wrongCode).result === "invalid" && Number(row(wrongCode).attempts) === 1 &&
    Number(row(wrongCode).verifications) === 0,
  wrongCode.error ?? JSON.stringify(row(wrongCode)),
);

const verified = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}');
  create temp table _r on commit drop as
    select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  reset role;
  select (select result from _r) as result,
         (select status from public.user_verifications where user_id = '${A}' and kind='phone') as status,
         (select phone from public.user_profiles where id = '${A}') as phone,
         (select consumed_at is not null from public.phone_verification_codes where user_id = '${A}') as consumed,
         (select count(*)::int from public.audit_logs where action='phone.verified' and actor_id='${A}') as audits;
  rollback;`);
check(
  "the correct code verifies the number and records it",
  verified.ok && row(verified).result === "verified" && row(verified).status === "verified" &&
    row(verified).phone === PHONE && row(verified).consumed === true,
  verified.error ?? JSON.stringify(row(verified)),
);

const expired = await sql(`begin; ${setup}
  insert into public.phone_verification_codes (user_id, phone, code_hash, expires_at)
  values ('${A}', '${PHONE}', '${HASH}', now() - interval '1 minute');
  ${asUser(A)}
  select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  rollback;`);
check(
  "an expired code is refused",
  expired.ok && row(expired).result === "expired",
  expired.error ?? JSON.stringify(row(expired)),
);

const otherUser = await sql(`begin; ${setup}
  insert into public.phone_verification_codes (user_id, phone, code_hash, expires_at)
  values ('${A}', '${PHONE}', '${HASH}', now() + interval '10 minutes');
  ${asUser(B)}
  select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  rollback;`);
check(
  "another account cannot confirm someone else's code",
  otherUser.ok && row(otherUser).result === "missing",
  otherUser.error ?? JSON.stringify(row(otherUser)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
