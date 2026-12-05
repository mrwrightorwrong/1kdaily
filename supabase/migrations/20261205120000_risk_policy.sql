-- Risk policy: versioned, flag-only thresholds.
--
-- A policy never restricts an account by itself. It only tells the risk screen
-- which records deserve attention; staff still make every decision.

create table if not exists public.risk_policies (
  version    text primary key,
  config     jsonb not null,
  is_active  boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.risk_policies enable row level security;
revoke all on public.risk_policies from anon, authenticated;
grant select, insert, update, delete on public.risk_policies to service_role;

insert into public.risk_policies (version, config, is_active)
select
  '2026-12',
  jsonb_build_object(
    'overdueWarningDays', 7,
    'overdueCriticalDays', 30,
    'savingsShortfallWarningPercent', 10,
    'savingsShortfallCriticalPercent', 25,
    'kycStaleDays', 7,
    'guarantorStaleDays', 7,
    'collateralStaleDays', 7
  ),
  true
where not exists (select 1 from public.risk_policies);

create or replace function public.admin_publish_risk_policy(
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
  v_before public.risk_policies;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_overdue_warning integer;
  v_overdue_critical integer;
  v_savings_warning numeric;
  v_savings_critical numeric;
  v_kyc integer;
  v_guarantor integer;
  v_collateral integer;
begin
  if not app.has_permission('config:write') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if p_version is null or p_version !~ '^[0-9]{4}-[0-9]{2}(-[a-z0-9]{1,12})?$' then
    raise exception 'Use a version such as 2026-12 or 2026-12-a.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_config) <> 'object' then
    raise exception 'The risk configuration must be an object.' using errcode = '22023';
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'A reason of at least 10 characters is required.' using errcode = '22023';
  end if;

  v_overdue_warning := (p_config->>'overdueWarningDays')::integer;
  v_overdue_critical := (p_config->>'overdueCriticalDays')::integer;
  v_savings_warning := (p_config->>'savingsShortfallWarningPercent')::numeric;
  v_savings_critical := (p_config->>'savingsShortfallCriticalPercent')::numeric;
  v_kyc := (p_config->>'kycStaleDays')::integer;
  v_guarantor := (p_config->>'guarantorStaleDays')::integer;
  v_collateral := (p_config->>'collateralStaleDays')::integer;

  if v_overdue_warning is null or v_overdue_warning < 1 or v_overdue_warning > 365
     or v_overdue_critical is null or v_overdue_critical < 1 or v_overdue_critical > 365
     or v_overdue_critical < v_overdue_warning then
    raise exception 'Overdue thresholds must be 1–365 days, with critical not below warning.'
      using errcode = '22023';
  end if;
  if v_savings_warning is null or v_savings_warning < 1 or v_savings_warning > 100
     or v_savings_critical is null or v_savings_critical < 1 or v_savings_critical > 100
     or v_savings_critical < v_savings_warning then
    raise exception 'Savings shortfall thresholds must be 1–100%%, with critical not below warning.'
      using errcode = '22023';
  end if;
  if v_kyc is null or v_kyc < 1 or v_kyc > 90
     or v_guarantor is null or v_guarantor < 1 or v_guarantor > 90
     or v_collateral is null or v_collateral < 1 or v_collateral > 90 then
    raise exception 'Review-queue age thresholds must be 1–90 days.' using errcode = '22023';
  end if;

  if exists (select 1 from public.risk_policies where version = p_version) then
    raise exception 'That risk policy version already exists.' using errcode = '23505';
  end if;

  select * into v_before
    from public.risk_policies
   where is_active
   order by created_at desc
   limit 1
   for update;

  update public.risk_policies set is_active = false where is_active;

  insert into public.risk_policies (version, config, is_active)
  values (p_version, p_config, true);

  perform app.log_audit(
    v_uid, null,
    'config.risk_policy_published',
    'risk_policy', p_version,
    case when v_before.version is null then null
      else jsonb_build_object('version', v_before.version, 'config', v_before.config)
    end,
    jsonb_build_object('version', p_version, 'config', p_config),
    v_reason, null, null
  );
end;
$$;

revoke all on function public.admin_publish_risk_policy(text, jsonb, text) from public;
grant execute on function public.admin_publish_risk_policy(text, jsonb, text) to authenticated;

create or replace function public.admin_risk_flags()
returns table (
  policy_version text,
  overdue_warning bigint,
  overdue_critical bigint,
  savings_warning bigint,
  savings_critical bigint,
  kyc_stale bigint,
  guarantor_stale bigint,
  collateral_stale bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_policy public.risk_policies;
  v_overdue_warning integer;
  v_overdue_critical integer;
  v_savings_warning numeric;
  v_savings_critical numeric;
  v_kyc_days integer;
  v_guarantor_days integer;
  v_collateral_days integer;
begin
  if auth.uid() is not null and not app.has_permission('loans:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  select * into v_policy
    from public.risk_policies
   where is_active
   order by created_at desc
   limit 1;

  if not found then
    return;
  end if;

  v_overdue_warning := (v_policy.config->>'overdueWarningDays')::integer;
  v_overdue_critical := (v_policy.config->>'overdueCriticalDays')::integer;
  v_savings_warning := (v_policy.config->>'savingsShortfallWarningPercent')::numeric;
  v_savings_critical := (v_policy.config->>'savingsShortfallCriticalPercent')::numeric;
  v_kyc_days := (v_policy.config->>'kycStaleDays')::integer;
  v_guarantor_days := (v_policy.config->>'guarantorStaleDays')::integer;
  v_collateral_days := (v_policy.config->>'collateralStaleDays')::integer;

  return query
  select v_policy.version,
         (
           select count(*)::bigint
             from public.loan_repayment_schedules s
            where s.due_date < current_date
              and s.status in ('upcoming', 'due', 'partially_paid', 'overdue')
              and s.total_kobo > s.paid_kobo
              and s.due_date <= current_date - v_overdue_warning
              and s.due_date > current_date - v_overdue_critical
         ),
         (
           select count(*)::bigint
             from public.loan_repayment_schedules s
            where s.due_date < current_date
              and s.status in ('upcoming', 'due', 'partially_paid', 'overdue')
              and s.total_kobo > s.paid_kobo
              and s.due_date <= current_date - v_overdue_critical
         ),
         (
           select count(*)::bigint
             from (
               select p.id,
                      coalesce(sum(d.paid_kobo), 0) as paid_kobo,
                      coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo
                 from public.savings_plans p
                 join public.savings_plan_days d on d.plan_id = p.id
                where p.status in ('active', 'paused', 'suspended')
                group by p.id
             ) x
            where x.due_kobo > 0
              and x.paid_kobo < x.due_kobo
              and (x.due_kobo - x.paid_kobo) * 100.0 / x.due_kobo >= v_savings_warning
              and (x.due_kobo - x.paid_kobo) * 100.0 / x.due_kobo < v_savings_critical
         ),
         (
           select count(*)::bigint
             from (
               select p.id,
                      coalesce(sum(d.paid_kobo), 0) as paid_kobo,
                      coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo
                 from public.savings_plans p
                 join public.savings_plan_days d on d.plan_id = p.id
                where p.status in ('active', 'paused', 'suspended')
                group by p.id
             ) x
            where x.due_kobo > 0
              and (x.due_kobo - x.paid_kobo) * 100.0 / x.due_kobo >= v_savings_critical
         ),
         (
           select count(*)::bigint from public.identity_documents d
            where d.status in ('pending', 'needs_review')
              and d.created_at < now() - (v_kyc_days || ' days')::interval
         ),
         (
           select count(*)::bigint from public.guarantors g
            where g.status in ('invited', 'accepted')
              and g.created_at < now() - (v_guarantor_days || ' days')::interval
         ),
         (
           select count(*)::bigint from public.collateral_records c
            where c.status in ('submitted', 'pending_verification', 'under_review')
              and c.created_at < now() - (v_collateral_days || ' days')::interval
         );
end;
$$;

revoke all on function public.admin_risk_flags() from public;
grant execute on function public.admin_risk_flags() to authenticated, service_role;
