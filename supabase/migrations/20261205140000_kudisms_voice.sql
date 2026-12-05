-- Allow KudiSMS as a voice OTP provider.

alter table public.phone_verification_codes
  drop constraint if exists phone_verification_codes_vendor_check;

alter table public.phone_verification_codes
  add constraint phone_verification_codes_vendor_check
  check (vendor in ('termii', 'smartsms', 'kudisms'));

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
  if p_vendor not in ('termii', 'smartsms', 'kudisms') then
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
