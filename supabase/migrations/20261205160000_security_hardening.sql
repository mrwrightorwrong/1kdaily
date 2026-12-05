-- Security hardening:
-- 1. only a super admin may change another staff account's status
-- 2. optional support-ticket rate limit (5 per hour per customer)

create or replace function public.admin_set_user_status(
  p_user_id uuid,
  p_status text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.user_profiles;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not app.has_permission('users:manage') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if p_status not in ('active', 'restricted', 'suspended', 'closed') then
    raise exception 'Unknown account status.' using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'A reason of at least 10 characters is required.' using errcode = '22023';
  end if;

  if p_user_id = v_uid then
    raise exception 'You cannot change your own account status.' using errcode = '22023';
  end if;

  if exists (select 1 from public.admin_user_roles where user_id = p_user_id)
     and not app.has_permission('config:write') then
    raise exception 'Only a super admin can change a staff account.' using errcode = '42501';
  end if;

  select * into v_profile from public.user_profiles where id = p_user_id for update;
  if not found then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;

  if v_profile.status = p_status then
    raise exception 'The account is already %.', p_status using errcode = '22023';
  end if;

  update public.user_profiles
     set status = p_status,
         updated_at = now()
   where id = p_user_id;

  perform app.log_audit(
    v_uid, null,
    'user.status_changed',
    'user_profile', p_user_id::text,
    jsonb_build_object('status', v_profile.status),
    jsonb_build_object('status', p_status),
    v_reason, null, null
  );
end;
$$;

revoke all on function public.admin_set_user_status(uuid, text, text) from public;
grant execute on function public.admin_set_user_status(uuid, text, text) to authenticated;

create or replace function public.create_support_ticket(p_category text, p_subject text, p_body text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_subject text := btrim(coalesce(p_subject, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_reference text;
  v_recent integer;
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

  select count(*) into v_recent
    from public.support_tickets
   where user_id = v_uid
     and created_at > now() - interval '1 hour';

  if v_recent >= 5 then
    raise exception 'You have opened several tickets recently. Wait an hour or reply to an existing one.'
      using errcode = '22023';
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
