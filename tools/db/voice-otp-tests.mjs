/**
 * Voice OTP storage and confirmation. Each case runs in a transaction that is
 * rolled back. Requires a valid SUPABASE_ACCESS_TOKEN in .env.migrate.local.
 * Run: node tools/db/voice-otp-tests.mjs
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

const requested = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}', 'smartsms', 'voice');
  reset role;
  select vendor, channel from public.phone_verification_codes where user_id = '${A}';
  rollback;`);
check(
  "a voice request stores the provider and channel",
  requested.ok && row(requested).vendor === "smartsms" && row(requested).channel === "voice",
  requested.error ?? JSON.stringify(row(requested)),
);

const verified = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}', 'smartsms', 'voice');
  create temp table _r on commit drop as
    select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  reset role;
  select (select result from _r) as result,
         (select vendor from public.user_verifications where user_id = '${A}' and kind='phone') as vendor,
         (select after_state->>'channel' from public.audit_logs
           where action = 'phone.verified' and actor_id = '${A}'
           order by created_at desc limit 1) as channel;
  rollback;`);
check(
  "voice verification records SmartSMS as the vendor",
  verified.ok && row(verified).result === "verified" && row(verified).vendor === "smartsms" &&
    row(verified).channel === "voice",
  verified.error ?? JSON.stringify(row(verified)),
);

const defaults = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}');
  reset role;
  select vendor, channel from public.phone_verification_codes where user_id = '${A}';
  rollback;`);
check(
  "the two-argument call still defaults to SMS/Termii",
  defaults.ok && row(defaults).vendor === "termii" && row(defaults).channel === "sms",
  defaults.error ?? JSON.stringify(row(defaults)),
);

const kudisms = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}', 'kudisms', 'voice');
  create temp table _r on commit drop as
    select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  reset role;
  select (select result from _r) as result,
         (select vendor from public.user_verifications where user_id = '${A}' and kind='phone') as vendor;
  rollback;`);
check(
  "KudiSMS voice codes store the correct vendor",
  kudisms.ok && row(kudisms).result === "verified" && row(kudisms).vendor === "kudisms",
  kudisms.error ?? JSON.stringify(row(kudisms)),
);

const rateLimit = await sql(`begin; ${setup}
  ${asUser(A)}
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  select public.create_phone_verification('${PHONE}', '${HASH}');
  rollback;`);
check(
  "more than three codes per hour is refused across channels",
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
         (select attempts from public.phone_verification_codes where user_id = '${A}') as attempts;
  rollback;`);
check(
  "a wrong voice code is rejected and counted",
  wrongCode.ok && row(wrongCode).result === "invalid" && Number(row(wrongCode).attempts) === 1,
  wrongCode.error ?? JSON.stringify(row(wrongCode)),
);

const expired = await sql(`begin; ${setup}
  insert into public.phone_verification_codes
    (user_id, phone, code_hash, expires_at, vendor, channel)
  values ('${A}', '${PHONE}', '${HASH}', now() - interval '1 minute', 'smartsms', 'voice');
  ${asUser(A)}
  select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  rollback;`);
check(
  "an expired voice code is refused",
  expired.ok && row(expired).result === "expired",
  expired.error ?? JSON.stringify(row(expired)),
);

const otherUser = await sql(`begin; ${setup}
  insert into public.phone_verification_codes
    (user_id, phone, code_hash, expires_at, vendor, channel)
  values ('${A}', '${PHONE}', '${HASH}', now() + interval '10 minutes', 'smartsms', 'voice');
  ${asUser(B)}
  select public.confirm_phone_verification('${PHONE}', '${HASH}') as result;
  rollback;`);
check(
  "another account cannot confirm someone else's voice code",
  otherUser.ok && row(otherUser).result === "missing",
  otherUser.error ?? JSON.stringify(row(otherUser)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
