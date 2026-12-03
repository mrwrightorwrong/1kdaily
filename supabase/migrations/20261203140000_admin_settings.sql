-- Eligibility policy publishing.
--
-- Policies are versioned because every assessment stores the version it used.
-- Publishing never edits an old row: a new version becomes active and the old
-- one stays exactly as it was for audit and reproducibility.

create or replace function public.admin_publish_eligibility_policy(
  p_version text,
  p_config jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_before public.eligibility_policies;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_multiplier numeric;
  v_min_savings numeric;
  v_min_tenure numeric;
  v_consistency numeric;
  v_dti numeric;
  v_max_tenor numeric;
  v_max_loan numeric;
begin
  if not app.has_permission('config:write') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if p_version is null or p_version !~ '^[0-9]{4}-[0-9]{2}(-[a-z0-9]{1,12})?$' then
    raise exception 'Use a version such as 2026-12 or 2026-12-a.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_config) <> 'object' then
    raise exception 'The policy configuration must be an object.' using errcode = '22023';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'A reason of at least 10 characters is required.' using errcode = '22023';
  end if;

  v_multiplier := (p_config->>'maxMultiplier')::numeric;
  v_min_savings := (p_config->>'minSavingsKobo')::numeric;
  v_min_tenure := (p_config->>'minTenureDays')::numeric;
  v_consistency := (p_config->>'minConsistencyPercent')::numeric;
  v_dti := (p_config->>'maxDtiPercent')::numeric;
  v_max_tenor := (p_config->>'maxTenorMonths')::numeric;
  v_max_loan := (p_config->>'maxLoanKobo')::numeric;

  if v_multiplier is null or v_multiplier < 1 or v_multiplier > 10 then
    raise exception 'The savings multiplier must be between 1 and 10.' using errcode = '22023';
  end if;
  if v_min_savings is null or v_min_savings < 0 then
    raise exception 'Minimum savings cannot be negative.' using errcode = '22023';
  end if;
  if v_min_tenure is null or v_min_tenure < 1 or v_min_tenure > 365 then
    raise exception 'Minimum tenure must be between 1 and 365 days.' using errcode = '22023';
  end if;
  if v_consistency is null or v_consistency < 0 or v_consistency > 100 then
    raise exception 'Consistency must be between 0 and 100 percent.' using errcode = '22023';
  end if;
  if v_dti is null or v_dti < 1 or v_dti > 100 then
    raise exception 'Maximum DTI must be between 1 and 100 percent.' using errcode = '22023';
  end if;
  if v_max_tenor is null or v_max_tenor < 1 or v_max_tenor > 60 then
    raise exception 'Maximum tenor must be between 1 and 60 months.' using errcode = '22023';
  end if;
  if v_max_loan is null or v_max_loan < 10000 then
    raise exception 'The maximum loan must be at least 100 naira.' using errcode = '22023';
  end if;

  if exists (select 1 from public.eligibility_policies where version = p_version) then
    raise exception 'That policy version already exists.' using errcode = '23505';
  end if;

  select * into v_before
    from public.eligibility_policies
   where is_active
   order by version desc
   limit 1
   for update;

  update public.eligibility_policies set is_active = false where is_active;

  insert into public.eligibility_policies (version, config, is_active)
  values (p_version, p_config, true);

  perform app.log_audit(
    v_uid, null,
    'config.eligibility_policy_published',
    'eligibility_policy', p_version,
    case when v_before.version is null then null
      else jsonb_build_object('version', v_before.version, 'config', v_before.config)
    end,
    jsonb_build_object('version', p_version, 'config', p_config),
    v_reason, null, null
  );
end;
$$;

revoke all on function public.admin_publish_eligibility_policy(text, jsonb, text) from public;
grant execute on function public.admin_publish_eligibility_policy(text, jsonb, text) to authenticated;
