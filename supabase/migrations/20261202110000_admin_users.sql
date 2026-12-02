-- Staff customer directory and account status decisions.
--
-- Emails live in auth.users, which is not exposed through the API. The
-- directory is a security-definer function so staff with users:read can see
-- the address they need to identify an account without granting table access.

create or replace function public.admin_list_users(
  p_search text default null,
  p_status text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  email text,
  first_name text,
  last_name text,
  phone text,
  status text,
  onboarding_step text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
begin
  -- auth.uid() is null for the service-role key, which the staff action uses
  -- only after its own permission check.
  if auth.uid() is not null and not app.has_permission('users:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in ('active', 'restricted', 'suspended', 'closed') then
    raise exception 'Unknown account status.' using errcode = '22023';
  end if;

  return query
  select p.id,
         u.email::text,
         p.first_name,
         p.last_name,
         p.phone,
         p.status,
         p.onboarding_step,
         p.created_at,
         u.last_sign_in_at
    from public.user_profiles p
    join auth.users u on u.id = p.id
   where (v_status is null or p.status = v_status)
     and (
       v_search is null
       or u.email ilike '%' || v_search || '%'
       or (p.first_name || ' ' || p.last_name) ilike '%' || v_search || '%'
       or coalesce(p.phone, '') ilike '%' || v_search || '%'
     )
   order by p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$$;

revoke all on function public.admin_list_users(text, text, integer) from public;
grant execute on function public.admin_list_users(text, text, integer) to authenticated, service_role;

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
