-- Voice OTP support for phone verification.
--
-- The code table records which provider and channel delivered the code, so the
-- verified record names the real vendor instead of always claiming Termii.
-- Codes remain hashed, single-use, expiring and rate-limited.

alter table public.phone_verification_codes
  add column if not exists vendor text not null default 'termii'
    check (vendor in ('termii', 'smartsms')),
  add column if not exists channel text not null default 'sms'
    check (channel in ('sms', 'voice'));

drop function if exists public.create_phone_verification(text, text);

create or replace function public.create_phone_verification(
  p_phone text,
  p_code_hash text,
  p_vendor text default 'termii',
  p_channel text default 'sms'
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
  if p_vendor not in ('termii', 'smartsms') then
    raise exception 'Unknown verification provider.' using errcode = '22023';
  end if;
  if p_channel not in ('sms', 'voice') then
    raise exception 'Unknown verification channel.' using errcode = '22023';
  end if;

  select count(*) into v_recent
    from public.phone_verification_codes
   where user_id = v_uid
     and created_at > now() - interval '1 hour';

  if v_recent >= 3 then
    raise exception 'Too many codes requested. Try again in an hour.' using errcode = '22023';
  end if;

  insert into public.phone_verification_codes
    (user_id, phone, code_hash, expires_at, vendor, channel)
  values
    (v_uid, p_phone, p_code_hash, now() + interval '10 minutes', p_vendor, p_channel)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_phone_verification(text, text, text, text) from public;
grant execute on function public.create_phone_verification(text, text, text, text) to authenticated;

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
     set status = 'verified',
         verified_at = now(),
         vendor = v_code.vendor,
         failure_code = null
   where user_id = v_uid and kind = 'phone';

  if not found then
    insert into public.user_verifications (user_id, kind, status, vendor, verified_at)
    values (v_uid, 'phone', 'verified', v_code.vendor, now());
  end if;

  update public.user_profiles set phone = p_phone where id = v_uid;

  perform app.log_audit(v_uid, null, 'phone.verified', 'user_verification', v_uid::text,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object(
      'status', 'verified',
      'phone_last4', right(p_phone, 4),
      'vendor', v_code.vendor,
      'channel', v_code.channel
    ),
    null, null, null);

  return 'verified';
end;
$$;

revoke all on function public.confirm_phone_verification(text, text) from public;
grant execute on function public.confirm_phone_verification(text, text) to authenticated;
