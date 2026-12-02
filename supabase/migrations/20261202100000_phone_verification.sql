-- Phone verification — one-time codes, hashed at rest
--
-- The six-digit code is generated and hashed in the server action with an HMAC
-- pepper; only the hash reaches the database. Confirmation is single-use,
-- expires after ten minutes and locks after five wrong attempts.

create table if not exists public.phone_verification_codes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  phone       text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash   text not null check (char_length(code_hash) = 64),
  attempts    integer not null default 0 check (attempts between 0 and 5),
  expires_at  timestamptz not null,
  consumed_at timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists phone_verification_codes_user_idx
  on public.phone_verification_codes (user_id, created_at desc);

revoke all on public.phone_verification_codes from anon, authenticated;
grant select, insert, update, delete on public.phone_verification_codes to service_role;
alter table public.phone_verification_codes enable row level security;

create or replace function public.create_phone_verification(
  p_phone text,
  p_code_hash text
)
returns uuid
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_recent integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a phone number in international format.' using errcode = '22023';
  end if;
  if p_code_hash is null or char_length(p_code_hash) <> 64 then
    raise exception 'Invalid verification request.' using errcode = '22023';
  end if;

  select count(*) into v_recent
    from public.phone_verification_codes
   where user_id = v_uid
     and created_at > now() - interval '1 hour';

  if v_recent >= 3 then
    raise exception 'Too many codes requested. Try again in an hour.' using errcode = '22023';
  end if;

  insert into public.phone_verification_codes (user_id, phone, code_hash, expires_at)
  values (v_uid, p_phone, p_code_hash, now() + interval '10 minutes')
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_phone_verification(text, text) from public;
grant execute on function public.create_phone_verification(text, text) to authenticated;

create or replace function public.confirm_phone_verification(
  p_phone text,
  p_code_hash text
)
returns text
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_code public.phone_verification_codes;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_code_hash is null then
    return 'invalid';
  end if;

  select * into v_code
    from public.phone_verification_codes
   where user_id = v_uid
     and phone = p_phone
     and consumed_at is null
   order by created_at desc
   limit 1
   for update;

  if not found then
    return 'missing';
  end if;
  if v_code.expires_at < now() then
    return 'expired';
  end if;
  if v_code.attempts >= 5 then
    return 'locked';
  end if;

  update public.phone_verification_codes
     set attempts = attempts + 1
   where id = v_code.id;

  if v_code.code_hash <> p_code_hash then
    return 'invalid';
  end if;

  update public.phone_verification_codes
     set consumed_at = now()
   where id = v_code.id;

  update public.user_verifications
     set status = 'verified', verified_at = now(), vendor = 'termii', failure_code = null
   where user_id = v_uid and kind = 'phone';

  if not found then
    insert into public.user_verifications (user_id, kind, status, vendor, verified_at)
    values (v_uid, 'phone', 'verified', 'termii', now());
  end if;

  update public.user_profiles set phone = p_phone where id = v_uid;

  perform app.log_audit(v_uid, null, 'phone.verified', 'user_verification', v_uid::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', 'verified', 'phone_last4', right(p_phone, 4)),
    null, null, null);

  return 'verified';
end;
$$;

revoke all on function public.confirm_phone_verification(text, text) from public;
grant execute on function public.confirm_phone_verification(text, text) to authenticated;
