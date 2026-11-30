/**
 * Phase 11 — preferences, channel dispatch and support tickets.
 * Every case is a transaction that is rolled back.
 * Run: node tools/db/notification-tests.mjs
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

const defaults = await sql(`begin; ${asUser(A)}
  select count(*)::int as rows from public.notification_preferences where user_id='${A}';
  rollback;`);
check(
  "accounts have defaults for every category and channel",
  defaults.ok && Number(row(defaults).rows) === 12,
  defaults.error ?? JSON.stringify(row(defaults)),
);

const marketingOff = await sql(`begin; ${asUser(A)}
  select enabled from public.notification_preferences
   where user_id='${A}' and category='marketing' and channel='email';
  rollback;`);
check(
  "marketing stays off until explicitly opted in",
  marketingOff.ok && row(marketingOff).enabled === false,
  marketingOff.error ?? JSON.stringify(row(marketingOff)),
);

const setPref = await sql(`begin; ${asUser(A)}
  select public.set_notification_preference('reminder', 'sms', true, '07:30');
  reset role;
  select enabled, reminder_time::text from public.notification_preferences
   where user_id='${A}' and category='reminder' and channel='sms';
  rollback;`);
check(
  "a customer can opt in to SMS reminders with a time",
  setPref.ok && row(setPref).enabled === true && row(setPref).reminder_time === "07:30:00",
  setPref.error ?? JSON.stringify(row(setPref)),
);

const securityGuard = await sql(`begin; ${asUser(A)}
  select public.set_notification_preference('security', 'in_app', false, null);
  rollback;`);
check(
  "in-app security notices cannot be muted",
  !securityGuard.ok && /22023/.test(securityGuard.error ?? ""),
  securityGuard.error ?? "",
);

const ticket = await sql(`begin; ${asUser(A)}
  select public.create_support_ticket('savings', 'My contribution is pending',
    'I funded my plan yesterday and it still says pending. Please check.');
  rollback;`);
check(
  "a customer can open a support ticket",
  ticket.ok && /^KD-SUP-[a-f0-9]{32}$/.test(String(row(ticket).create_support_ticket ?? "")),
  ticket.error ?? JSON.stringify(row(ticket)),
);

const ticketValidation = await sql(`begin; ${asUser(A)}
  select public.create_support_ticket('savings', 'Hi', 'short');
  rollback;`);
check(
  "weak ticket content is refused",
  !ticketValidation.ok && /22023/.test(ticketValidation.error ?? ""),
  ticketValidation.error ?? "",
);

const replyGuard = await sql(`begin; ${asUser(A)}
  insert into public.support_tickets (id, reference, user_id, category, subject, body)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'KD-SUP-GUARD', '${A}', 'other',
          'Guard test', 'A body long enough for validation to pass.');
  ${asUser(A)}
  select public.reply_support_ticket('aaaaaaaa-0000-4000-8000-000000000001', 'A reply from the customer');
  rollback;`);
check(
  "a customer cannot reply to their own ticket as staff",
  !replyGuard.ok && /42501/.test(replyGuard.error ?? ""),
  replyGuard.error ?? "",
);

const staffReplyWithRole = await sql(`begin; ${asUser(A)}
  select public.create_support_ticket('account', 'Please update my phone',
    'I changed my phone number and cannot receive codes.');
  reset role;
  ${asUser("44444444-4444-4444-4444-444444444444")}
  select public.reply_support_ticket(
    (select id from public.support_tickets where user_id='${A}' limit 1),
    'Thanks, we can help with that. Sign in to update your phone.');
  reset role;
  select status, (reply is not null) as replied,
         (select count(*)::int from public.notifications
           where user_id='${A}' and kind='support.reply') as notices
    from public.support_tickets where user_id='${A}' limit 1;
  rollback;`);
check(
  "staff can reply and the customer is notified",
  staffReplyWithRole.ok && row(staffReplyWithRole).status === "answered" &&
    row(staffReplyWithRole).replied === true && Number(row(staffReplyWithRole).notices) === 1,
  staffReplyWithRole.error ?? JSON.stringify(row(staffReplyWithRole)),
);

const isolation = await sql(`begin; ${asUser(A)}
  select public.create_support_ticket('other', 'Private question here',
    'This ticket belongs to the first customer.');
  ${asUser(B)}
  select count(*)::int as visible from public.support_tickets where user_id='${A}';
  rollback;`);
check(
  "another customer cannot see the ticket",
  isolation.ok && Number(row(isolation).visible) === 0,
  isolation.error ?? JSON.stringify(row(isolation)),
);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed.`);
process.exitCode = passed === results.length ? 0 : 1;
