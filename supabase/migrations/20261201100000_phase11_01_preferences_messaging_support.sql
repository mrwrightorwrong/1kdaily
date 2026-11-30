-- Phase 11 · 01 — unified notification preferences, SMS outbox and support tickets
--
-- Domain code records a notification. Channel selection, template choice,
-- provider retries and cost live in the messaging layer; no domain module calls
-- an SMS API directly. Nothing here marks a message sent — that status can only
-- be written after a provider accepts it.

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------

create table if not exists public.notification_preferences (
  user_id       uuid not null references auth.users(id) on delete cascade,
  category      text not null check (category in ('security','transaction','reminder','marketing')),
  channel       text not null check (channel in ('in_app','email','sms')),
  enabled       boolean not null default true,
  reminder_time time,
  updated_at    timestamptz not null default now(),
  primary key (user_id, category, channel)
);

-- Defaults for existing accounts. Marketing stays off until explicitly consented.
insert into public.notification_preferences (user_id, category, channel, enabled)
select u.id, defaults.category, defaults.channel, defaults.enabled
  from auth.users u
  cross join (values
    ('security', 'in_app', true),
    ('security', 'email', true),
    ('security', 'sms', false),
    ('transaction', 'in_app', true),
    ('transaction', 'email', true),
    ('transaction', 'sms', false),
    ('reminder', 'in_app', true),
    ('reminder', 'email', true),
    ('reminder', 'sms', false),
    ('marketing', 'in_app', false),
    ('marketing', 'email', false),
    ('marketing', 'sms', false)
  ) as defaults(category, channel, enabled)
on conflict do nothing;

-- Migrate Phase 3 savings reminder choices into the single table.
insert into public.notification_preferences (user_id, category, channel, enabled, reminder_time)
select p.user_id, 'reminder', c.channel, c.channel = any(p.channels), p.reminder_time
  from public.savings_reminder_preferences p
  cross join (values ('in_app'), ('email'), ('sms')) as c(channel)
on conflict (user_id, category, channel) do update
  set enabled = excluded.enabled,
      reminder_time = excluded.reminder_time,
      updated_at = now();

create or replace function public.set_notification_preference(
  p_category text,
  p_channel text,
  p_enabled boolean,
  p_reminder_time time default null
)
returns void
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_category not in ('security','transaction','reminder','marketing')
     or p_channel not in ('in_app','email','sms') then
    raise exception 'Unknown preference.' using errcode = '22023';
  end if;
  if p_category = 'security' and p_channel = 'in_app' and not p_enabled then
    raise exception 'Security notices cannot be muted.' using errcode = '22023';
  end if;

  insert into public.notification_preferences (user_id, category, channel, enabled, reminder_time)
  values (v_uid, p_category, p_channel, p_enabled, p_reminder_time)
  on conflict (user_id, category, channel) do update
    set enabled = excluded.enabled,
        reminder_time = coalesce(excluded.reminder_time, public.notification_preferences.reminder_time),
        updated_at = now();
end;
$$;

revoke all on function public.set_notification_preference(text, text, boolean, time) from public;
grant execute on function public.set_notification_preference(text, text, boolean, time) to authenticated;

revoke all on public.notification_preferences from anon, authenticated;
grant select on public.notification_preferences to authenticated;
grant select, insert, update, delete on public.notification_preferences to service_role;
alter table public.notification_preferences enable row level security;

drop policy if exists notification_prefs_own on public.notification_preferences;
create policy notification_prefs_own on public.notification_preferences for select to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- SMS delivery outbox
-- ---------------------------------------------------------------------------

create table if not exists public.sms_templates (
  key          text primary key check (key ~ '^[a-z][a-z0-9_.]{2,60}$'),
  category     text not null check (category in ('security','transaction','reminder','marketing')),
  body         text not null check (char_length(body) between 10 and 480),
  is_active    boolean not null default true,
  updated_at   timestamptz not null default now()
);

insert into public.sms_templates (key, category, body) values
  ('security.alert', 'security', '1kDaily: a security change was made on your account. If this was not you, contact support immediately.'),
  ('contribution.confirmed', 'transaction', '1kDaily: your savings contribution was confirmed. Check the app for the updated record.'),
  ('repayment.confirmed', 'transaction', '1kDaily: your repayment was verified and your schedule has been updated.'),
  ('repayment.due', 'reminder', '1kDaily: an instalment is due soon. Open the app to review your repayment schedule.'),
  ('guarantor.request', 'transaction', '1kDaily: someone has invited you to be a guarantor. Sign in to review the request.')
on conflict (key) do nothing;

create table if not exists public.sms_messages (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  phone          text not null check (char_length(phone) between 8 and 20),
  template_key   text not null references public.sms_templates(key),
  body           text not null check (char_length(body) <= 480),
  status         text not null default 'queued'
                   check (status in ('queued','sending','sent','failed','skipped')),
  provider       text,
  provider_id    text,
  attempts       integer not null default 0 check (attempts between 0 and 5),
  last_error     text,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz
);

create index if not exists sms_messages_status_idx on public.sms_messages (status, created_at);
create index if not exists sms_messages_user_idx on public.sms_messages (user_id, created_at desc);

create table if not exists public.sms_attempts (
  id           bigint generated always as identity primary key,
  message_id   uuid not null references public.sms_messages(id) on delete cascade,
  provider     text not null,
  status       text not null,
  error        text,
  created_at   timestamptz not null default now()
);

create table if not exists public.notification_deliveries (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel         text not null check (channel in ('email','sms')),
  status          text not null check (status in ('queued','sent','failed','skipped')),
  detail          text,
  created_at      timestamptz not null default now(),
  primary key (notification_id, channel)
);

revoke all on public.sms_messages, public.sms_attempts, public.sms_templates,
              public.notification_deliveries from anon, authenticated;
grant select on public.sms_templates to authenticated;
grant select, insert, update, delete on public.sms_messages, public.sms_attempts,
     public.sms_templates, public.notification_deliveries to service_role;

-- ---------------------------------------------------------------------------
-- Support tickets
-- ---------------------------------------------------------------------------

create table if not exists public.support_tickets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  reference     text not null unique,
  category      text not null check (category in ('savings','loan','identity','account','other')),
  subject       text not null check (char_length(subject) between 5 and 140),
  body          text not null check (char_length(body) between 10 and 2000),
  status        text not null default 'open' check (status in ('open','answered','closed')),
  reply         text,
  replied_by    uuid references auth.users(id),
  replied_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status, created_at);

drop trigger if exists support_tickets_touch on public.support_tickets;
create trigger support_tickets_touch before update on public.support_tickets
  for each row execute function app.touch_updated_at();

revoke all on public.support_tickets from anon, authenticated;
grant select on public.support_tickets to authenticated;
grant select, insert, update, delete on public.support_tickets to service_role;
alter table public.support_tickets enable row level security;

drop policy if exists support_tickets_own on public.support_tickets;
create policy support_tickets_own on public.support_tickets for select to authenticated
  using (user_id = auth.uid());
drop policy if exists support_tickets_staff on public.support_tickets;
create policy support_tickets_staff on public.support_tickets for select to authenticated
  using (app.has_permission('users:read'));

create or replace function public.create_support_ticket(
  p_category text,
  p_subject text,
  p_body text
)
returns text
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_reference text;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_category not in ('savings','loan','identity','account','other') then
    raise exception 'Choose a category.' using errcode = '22023';
  end if;
  if char_length(v_subject) < 5 or char_length(v_subject) > 140 then
    raise exception 'Enter a subject of 5 to 140 characters.' using errcode = '22023';
  end if;
  if char_length(v_body) < 10 or char_length(v_body) > 2000 then
    raise exception 'Describe your question in 10 to 2000 characters.' using errcode = '22023';
  end if;

  v_reference := 'KD-SUP-' || replace(gen_random_uuid()::text, '-', '');
  insert into public.support_tickets (user_id, reference, category, subject, body)
  values (v_uid, v_reference, p_category, left(v_subject, 140), left(v_body, 2000));

  perform app.log_audit(v_uid, null, 'support.ticket_opened', 'support_ticket', v_reference,
    null, jsonb_build_object('category', p_category), null, null, null);
  return v_reference;
end;
$$;

revoke all on function public.create_support_ticket(text, text, text) from public;
grant execute on function public.create_support_ticket(text, text, text) to authenticated;

create or replace function public.reply_support_ticket(p_ticket_id uuid, p_reply text)
returns void
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_reply text := btrim(coalesce(p_reply, ''));
begin
  if v_uid is null or not app.has_permission('users:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;
  if char_length(v_reply) < 10 then
    raise exception 'A reply of at least 10 characters is required.' using errcode = '22023';
  end if;

  update public.support_tickets
     set status = 'answered',
         reply = left(v_reply, 2000),
         replied_by = v_uid,
         replied_at = now()
   where id = p_ticket_id;

  if not found then
    raise exception 'Ticket not found.' using errcode = 'P0002';
  end if;

  perform app.notify((select user_id from public.support_tickets where id = p_ticket_id),
    'support.reply', 'Support replied to your ticket',
    'Open Help & Support to read the reply.', '/app/support');
end;
$$;

revoke all on function public.reply_support_ticket(uuid, text) from public;
grant execute on function public.reply_support_ticket(uuid, text) to authenticated;
