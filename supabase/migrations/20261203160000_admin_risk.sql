-- Read-only risk indicators from stored records. No thresholds or risk grades
-- are invented here; the page shows raw counts and amounts.

create or replace function public.admin_risk_snapshot()
returns table (
  overdue_installments bigint,
  overdue_amount_kobo numeric,
  overdue_applications bigint,
  oldest_overdue date,
  savings_behind_plans bigint,
  savings_shortfall_kobo numeric,
  assessments_30d bigint,
  eligible_30d bigint,
  top_binding_constraint text
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_overdue_installments bigint;
  v_overdue_amount numeric;
  v_overdue_applications bigint;
  v_oldest date;
  v_behind_plans bigint;
  v_shortfall numeric;
  v_assessments bigint;
  v_eligible bigint;
  v_top text;
begin
  if auth.uid() is not null and not app.has_permission('loans:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  select count(*),
         coalesce(sum(greatest(s.total_kobo - s.paid_kobo, 0)), 0),
         count(distinct s.application_id),
         min(s.due_date)
    into v_overdue_installments, v_overdue_amount, v_overdue_applications, v_oldest
    from public.loan_repayment_schedules s
   where s.due_date < current_date
     and s.status in ('upcoming', 'due', 'partially_paid', 'overdue')
     and s.total_kobo > s.paid_kobo;

  select count(*), coalesce(sum(greatest(x.due_kobo - x.paid_kobo, 0)), 0)
    into v_behind_plans, v_shortfall
    from (
      select p.id,
             coalesce(sum(d.paid_kobo), 0) as paid_kobo,
             coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo
        from public.savings_plans p
        join public.savings_plan_days d on d.plan_id = p.id
       where p.status in ('active', 'paused', 'suspended')
       group by p.id
    ) x
   where x.paid_kobo < x.due_kobo;

  select count(*),
         count(*) filter (where a.eligible)
    into v_assessments, v_eligible
    from public.loan_eligibility_assessments a
   where a.created_at > now() - interval '30 days';

  select a.binding_constraint
    into v_top
    from public.loan_eligibility_assessments a
   where a.created_at > now() - interval '30 days'
   group by a.binding_constraint
   order by count(*) desc
   limit 1;

  return query
  select v_overdue_installments,
         v_overdue_amount,
         v_overdue_applications,
         v_oldest,
         v_behind_plans,
         v_shortfall,
         v_assessments,
         v_eligible,
         v_top;
end;
$$;

revoke all on function public.admin_risk_snapshot() from public;
grant execute on function public.admin_risk_snapshot() to authenticated, service_role;

create or replace function public.admin_risk_overdue(p_limit integer default 20)
returns table (
  schedule_id uuid,
  application_id uuid,
  reference text,
  email text,
  first_name text,
  last_name text,
  due_date date,
  days_overdue integer,
  amount_kobo numeric,
  status text
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if auth.uid() is not null and not app.has_permission('loans:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  return query
  select s.id,
         s.application_id,
         a.reference,
         u.email::text,
         pr.first_name,
         pr.last_name,
         s.due_date,
         (current_date - s.due_date)::integer,
         greatest(s.total_kobo - s.paid_kobo, 0),
         s.status
    from public.loan_repayment_schedules s
    join public.loan_applications a on a.id = s.application_id
    join auth.users u on u.id = s.user_id
    join public.user_profiles pr on pr.id = s.user_id
   where s.due_date < current_date
     and s.status in ('upcoming', 'due', 'partially_paid', 'overdue')
     and s.total_kobo > s.paid_kobo
   order by s.due_date asc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;

revoke all on function public.admin_risk_overdue(integer) from public;
grant execute on function public.admin_risk_overdue(integer) to authenticated, service_role;
