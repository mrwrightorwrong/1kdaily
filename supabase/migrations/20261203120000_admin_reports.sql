-- Staff report rows. Each function checks reports:export and returns only the
-- columns needed for a CSV export. Authentication emails come from auth.users
-- inside the security-definer function.

create or replace function public.admin_report_savings(
  p_from date default null,
  p_to date default null
)
returns table (
  plan_id uuid,
  email text,
  first_name text,
  last_name text,
  plan_name text,
  status text,
  daily_kobo numeric,
  duration_days integer,
  start_date date,
  end_date date,
  paid_kobo numeric,
  due_kobo numeric,
  missed_days integer,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_from date := coalesce(p_from, current_date - 30);
  v_to date := coalesce(p_to, current_date);
begin
  if auth.uid() is not null and not app.has_permission('reports:export') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;
  if v_from > v_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;

  return query
  select p.id,
         u.email::text,
         pr.first_name,
         pr.last_name,
         p.name,
         p.status,
         p.daily_amount_kobo,
         p.duration_days,
         p.start_date,
         p.end_date,
         coalesce(a.paid_kobo, 0),
         coalesce(a.due_kobo, 0),
         coalesce(a.missed_days, 0)::integer,
         p.created_at
    from public.savings_plans p
    join auth.users u on u.id = p.user_id
    join public.user_profiles pr on pr.id = p.user_id
    left join lateral (
      select coalesce(sum(d.paid_kobo), 0) as paid_kobo,
             coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo,
             count(*) filter (where d.status = 'missed') as missed_days
        from public.savings_plan_days d
       where d.plan_id = p.id
    ) a on true
   where p.created_at >= (v_from::timestamp AT TIME ZONE 'Africa/Lagos')
     and p.created_at < ((v_to + 1)::timestamp AT TIME ZONE 'Africa/Lagos')
   order by p.created_at desc;
end;
$$;

revoke all on function public.admin_report_savings(date, date) from public;
grant execute on function public.admin_report_savings(date, date) to authenticated, service_role;

create or replace function public.admin_report_withdrawals(
  p_from date default null,
  p_to date default null
)
returns table (
  withdrawal_id uuid,
  reference text,
  email text,
  first_name text,
  last_name text,
  amount_kobo numeric,
  status text,
  plan_name text,
  requested_at timestamptz,
  decided_at timestamptz,
  decision_reason text,
  provider_reference text,
  paid_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_from date := coalesce(p_from, current_date - 30);
  v_to date := coalesce(p_to, current_date);
begin
  if auth.uid() is not null and not app.has_permission('reports:export') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;
  if v_from > v_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;

  return query
  select w.id,
         w.reference,
         u.email::text,
         pr.first_name,
         pr.last_name,
         w.amount_kobo,
         w.status,
         sp.name,
         w.requested_at,
         w.decided_at,
         w.decision_reason,
         w.provider_reference,
         w.paid_at
    from public.withdrawal_requests w
    join auth.users u on u.id = w.user_id
    join public.user_profiles pr on pr.id = w.user_id
    left join public.savings_plans sp on sp.id = w.plan_id
   where w.requested_at >= (v_from::timestamp AT TIME ZONE 'Africa/Lagos')
     and w.requested_at < ((v_to + 1)::timestamp AT TIME ZONE 'Africa/Lagos')
   order by w.requested_at desc;
end;
$$;

revoke all on function public.admin_report_withdrawals(date, date) from public;
grant execute on function public.admin_report_withdrawals(date, date) to authenticated, service_role;

create or replace function public.admin_report_loans(
  p_from date default null,
  p_to date default null
)
returns table (
  application_id uuid,
  reference text,
  email text,
  first_name text,
  last_name text,
  requested_amount_kobo numeric,
  tenor_months integer,
  purpose text,
  status text,
  principal_kobo numeric,
  total_payable_kobo numeric,
  created_at timestamptz,
  decided_at timestamptz,
  disbursed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_from date := coalesce(p_from, current_date - 30);
  v_to date := coalesce(p_to, current_date);
begin
  if auth.uid() is not null and not app.has_permission('reports:export') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;
  if v_from > v_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;

  return query
  select a.id,
         a.reference,
         u.email::text,
         pr.first_name,
         pr.last_name,
         a.requested_amount_kobo,
         a.tenor_months,
         a.purpose,
         a.status,
         o.principal_kobo,
         o.total_payable_kobo,
         a.created_at,
         a.decided_at,
         a.disbursed_at
    from public.loan_applications a
    join auth.users u on u.id = a.user_id
    join public.user_profiles pr on pr.id = a.user_id
    left join lateral (
      select lo.principal_kobo, lo.total_payable_kobo
        from public.loan_offers lo
       where lo.application_id = a.id
       order by lo.created_at desc
       limit 1
    ) o on true
   where a.created_at >= (v_from::timestamp AT TIME ZONE 'Africa/Lagos')
     and a.created_at < ((v_to + 1)::timestamp AT TIME ZONE 'Africa/Lagos')
   order by a.created_at desc;
end;
$$;

revoke all on function public.admin_report_loans(date, date) from public;
grant execute on function public.admin_report_loans(date, date) to authenticated, service_role;

create or replace function public.admin_report_repayments(
  p_from date default null,
  p_to date default null
)
returns table (
  repayment_id uuid,
  application_reference text,
  email text,
  first_name text,
  last_name text,
  amount_kobo numeric,
  provider text,
  provider_reference text,
  paid_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_from date := coalesce(p_from, current_date - 30);
  v_to date := coalesce(p_to, current_date);
begin
  if auth.uid() is not null and not app.has_permission('reports:export') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;
  if v_from > v_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;

  return query
  select r.id,
         a.reference,
         u.email::text,
         pr.first_name,
         pr.last_name,
         r.amount_kobo,
         r.provider,
         r.provider_reference,
         r.paid_at,
         r.created_at
    from public.loan_repayments r
    join public.loan_applications a on a.id = r.application_id
    join auth.users u on u.id = r.user_id
    join public.user_profiles pr on pr.id = r.user_id
   where r.paid_at >= (v_from::timestamp AT TIME ZONE 'Africa/Lagos')
     and r.paid_at < ((v_to + 1)::timestamp AT TIME ZONE 'Africa/Lagos')
   order by r.paid_at desc;
end;
$$;

revoke all on function public.admin_report_repayments(date, date) from public;
grant execute on function public.admin_report_repayments(date, date) to authenticated, service_role;
