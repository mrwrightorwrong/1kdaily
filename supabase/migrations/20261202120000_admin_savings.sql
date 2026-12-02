-- Staff savings oversight: portfolio totals and a per-plan view built from the
-- stored plan days. No customer PII beyond name, email and phone is returned.

create or replace function public.admin_savings_overview(
  p_search text default null,
  p_status text default null,
  p_attention boolean default false,
  p_limit integer default 100
)
returns table (
  plan_id uuid,
  user_id uuid,
  email text,
  first_name text,
  last_name text,
  plan_name text,
  product_name text,
  daily_kobo numeric,
  duration_days integer,
  start_date date,
  end_date date,
  status text,
  paid_days integer,
  paid_kobo numeric,
  due_kobo numeric,
  missed_days integer,
  grace_days integer,
  next_due date,
  last_paid_at timestamptz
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
  if auth.uid() is not null and not app.has_permission('savings:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in (
    'draft', 'pending_activation', 'active', 'paused', 'completed', 'cancelled', 'suspended'
  ) then
    raise exception 'Unknown plan status.' using errcode = '22023';
  end if;

  return query
  select p.id,
         p.user_id,
         u.email::text,
         pr.first_name,
         pr.last_name,
         p.name,
         sp.name,
         p.daily_amount_kobo,
         p.duration_days,
         p.start_date,
         p.end_date,
         p.status,
         coalesce(a.paid_days, 0)::integer,
         coalesce(a.paid_kobo, 0),
         coalesce(a.due_kobo, 0),
         coalesce(a.missed_days, 0)::integer,
         coalesce(a.grace_days, 0)::integer,
         a.next_due,
         a.last_paid_at
    from public.savings_plans p
    join auth.users u on u.id = p.user_id
    join public.user_profiles pr on pr.id = p.user_id
    join public.savings_products sp on sp.id = p.product_id
    left join lateral (
      select count(*) filter (where d.status = 'paid') as paid_days,
             coalesce(sum(d.paid_kobo), 0) as paid_kobo,
             coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo,
             count(*) filter (where d.status = 'missed') as missed_days,
             count(*) filter (where d.status = 'grace') as grace_days,
             min(d.business_date) filter (where d.status = 'scheduled') as next_due,
             max(d.updated_at) filter (where d.status = 'paid') as last_paid_at
        from public.savings_plan_days d
       where d.plan_id = p.id
    ) a on true
   where (v_status is null or p.status = v_status)
     and (not coalesce(p_attention, false) or (
       p.status in ('active', 'paused', 'suspended')
       and (
         coalesce(a.missed_days, 0) + coalesce(a.grace_days, 0) > 0
         or coalesce(a.paid_kobo, 0) < coalesce(a.due_kobo, 0)
       )
     ))
     and (
       v_search is null
       or p.name ilike '%' || v_search || '%'
       or coalesce(p.goal, '') ilike '%' || v_search || '%'
       or u.email ilike '%' || v_search || '%'
       or (pr.first_name || ' ' || pr.last_name) ilike '%' || v_search || '%'
     )
   order by
     case p.status when 'active' then 0 when 'paused' then 1 else 2 end,
     (coalesce(a.missed_days, 0) + coalesce(a.grace_days, 0)) desc,
     p.created_at desc
   limit greatest(1, least(coalesce(p_limit, 100), 200));
end;
$$;

revoke all on function public.admin_savings_overview(text, text, boolean, integer) from public;
grant execute on function public.admin_savings_overview(text, text, boolean, integer) to authenticated, service_role;

drop function if exists public.admin_savings_totals();

create or replace function public.admin_savings_totals()
returns table (
  plans bigint,
  active_plans bigint,
  completed_plans bigint,
  cancelled_plans bigint,
  paid_kobo numeric,
  due_kobo numeric,
  missed_days bigint,
  grace_days bigint,
  behind_plans bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog, pg_temp
as $$
begin
  if auth.uid() is not null and not app.has_permission('savings:read') then
    raise exception 'Permission denied.' using errcode = '42501';
  end if;

  return query
  with per_plan as (
    select p.id,
           p.status,
           coalesce(a.paid_kobo, 0) as paid_kobo,
           coalesce(a.due_kobo, 0) as due_kobo
      from public.savings_plans p
      left join lateral (
        select coalesce(sum(d.paid_kobo), 0) as paid_kobo,
               coalesce(sum(d.expected_kobo) filter (where d.business_date <= current_date), 0) as due_kobo
          from public.savings_plan_days d
         where d.plan_id = p.id
      ) a on true
  ),
  day_counts as (
    select count(*) filter (
             where d.status = 'missed' and p.status in ('active', 'paused', 'suspended')
           )::bigint as missed_days,
           count(*) filter (
             where d.status = 'grace' and p.status in ('active', 'paused', 'suspended')
           )::bigint as grace_days
      from public.savings_plan_days d
      join public.savings_plans p on p.id = d.plan_id
  )
  select (select count(*) from per_plan)::bigint,
         (select count(*) from per_plan where status = 'active')::bigint,
         (select count(*) from per_plan where status = 'completed')::bigint,
         (select count(*) from per_plan where status = 'cancelled')::bigint,
         (select coalesce(sum(per_plan.paid_kobo), 0) from per_plan),
         (select coalesce(sum(per_plan.due_kobo), 0) from per_plan),
         (select day_counts.missed_days from day_counts),
         (select day_counts.grace_days from day_counts),
         (select count(*) from per_plan
           where status in ('active', 'paused', 'suspended')
             and per_plan.paid_kobo < per_plan.due_kobo)::bigint;
end;
$$;

revoke all on function public.admin_savings_totals() from public;
grant execute on function public.admin_savings_totals() to authenticated, service_role;
