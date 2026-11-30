-- Phase 9 · 02 — due-date reminders and finance visibility
--
-- Reminders are in-app notifications generated from the frozen instalment
-- schedule. A (record, kind, day) key means a rerun can never notify twice.

create table if not exists public.repayment_reminders (
  id            uuid primary key default gen_random_uuid(),
  installment_id uuid not null references public.loan_repayment_schedules(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('due_soon','due_today','overdue')),
  due_date      date not null,
  sent_on       date not null default current_date,
  created_at    timestamptz not null default now(),
  unique (installment_id, kind, sent_on)
);

create index if not exists repayment_reminders_user_idx
  on public.repayment_reminders (user_id, sent_on desc);

revoke all on public.repayment_reminders from anon, authenticated;
grant select on public.repayment_reminders to authenticated;
grant select, insert, delete on public.repayment_reminders to service_role;
alter table public.repayment_reminders enable row level security;

drop policy if exists repayment_reminders_own on public.repayment_reminders;
create policy repayment_reminders_own on public.repayment_reminders for select to authenticated
  using (user_id = auth.uid());

-- Service-role only: the cron calls this, a customer never can.
create or replace function public.dispatch_repayment_reminders(p_today date default current_date)
returns integer
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_installment record;
  v_kind text;
  v_count integer := 0;
begin
  for v_installment in
    select s.id, s.user_id, s.due_date, s.installment_number,
           a.reference
      from public.loan_repayment_schedules s
      join public.loan_applications a on a.id = s.application_id
     where s.status <> 'paid'
       and s.due_date between p_today - 30 and p_today + 3
     order by s.due_date
     for update of s skip locked
  loop
    v_kind := case
      when v_installment.due_date < p_today then 'overdue'
      when v_installment.due_date = p_today then 'due_today'
      else 'due_soon'
    end;

    insert into public.repayment_reminders (installment_id, user_id, kind, due_date, sent_on)
    values (v_installment.id, v_installment.user_id, v_kind, v_installment.due_date, p_today)
    on conflict do nothing;

    if found then
      perform app.notify(
        v_installment.user_id,
        'repayment.' || v_kind,
        case v_kind
          when 'overdue' then 'Repayment is overdue'
          when 'due_today' then 'Repayment is due today'
          else 'Repayment coming up'
        end,
        'Instalment ' || v_installment.installment_number || ' for ' || v_installment.reference ||
          ' is due on ' || to_char(v_installment.due_date, 'DD Mon YYYY') || '.',
        '/app/repayments');

      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.dispatch_repayment_reminders(date) from public;
grant execute on function public.dispatch_repayment_reminders(date) to service_role;

-- Finance staff need to read loan repayments to report on them. No write access
-- is granted; all posting still goes through the verified RPCs.
insert into public.admin_role_permissions (role_id, permission_id)
select r.id, p.id
from public.admin_roles r, public.admin_permissions p
where r.key = 'finance_admin' and p.key = 'loans:read'
on conflict do nothing;
