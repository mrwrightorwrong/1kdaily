-- Phase 9 · 01 — customer-initiated repayments through a verified payment intent
--
-- Same rule as contributions: a browser response or a webhook body alone never
-- changes a balance. The customer starts an intent, Paystack collects money, and
-- only a server-side verify followed by confirm_repayment posts the ledger and
-- allocates the money to instalments.

create table if not exists public.loan_repayment_intents (
  id                 uuid primary key default gen_random_uuid(),
  reference          text not null unique,
  application_id     uuid not null references public.loan_applications(id) on delete restrict,
  user_id            uuid not null references auth.users(id) on delete restrict,
  amount_kobo        numeric(20,0) not null check (amount_kobo > 0),
  status             text not null default 'initiated'
                       check (status in ('initiated','confirmed','failed')),
  provider           text not null default 'paystack',
  provider_reference text,
  channel            text,
  idempotency_key    text check (idempotency_key is null or char_length(idempotency_key) <= 100),
  failure_code       text,
  loan_repayment_id  uuid references public.loan_repayments(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  confirmed_at       timestamptz
);

create unique index if not exists loan_repayment_intents_provider_ref_idx
  on public.loan_repayment_intents (provider, provider_reference)
  where provider_reference is not null;

create unique index if not exists loan_repayment_intents_idempotency_idx
  on public.loan_repayment_intents (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists loan_repayment_intents_user_idx
  on public.loan_repayment_intents (user_id, created_at desc);

drop trigger if exists loan_repayment_intents_touch on public.loan_repayment_intents;
create trigger loan_repayment_intents_touch
  before update on public.loan_repayment_intents
  for each row execute function app.touch_updated_at();

revoke all on public.loan_repayment_intents from anon, authenticated;
grant select on public.loan_repayment_intents to authenticated;
grant select, insert, update, delete on public.loan_repayment_intents to service_role;
alter table public.loan_repayment_intents enable row level security;

drop policy if exists repayment_intents_own on public.loan_repayment_intents;
create policy repayment_intents_own on public.loan_repayment_intents for select to authenticated
  using (user_id = auth.uid());
drop policy if exists repayment_intents_staff on public.loan_repayment_intents;
create policy repayment_intents_staff on public.loan_repayment_intents for select to authenticated
  using (app.has_permission('loans:read'));

-- ---------------------------------------------------------------------------
-- Start an intent (customer)
-- ---------------------------------------------------------------------------

create or replace function public.initiate_repayment(
  p_application_id uuid,
  p_amount_kobo numeric,
  p_idempotency_key text default null
)
returns table (intent_id uuid, reference text)
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_app public.loan_applications;
  v_outstanding numeric;
  v_existing public.loan_repayment_intents;
  v_id uuid;
  v_reference text;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Enter an amount greater than zero.' using errcode = '22023';
  end if;

  select * into v_app
    from public.loan_applications
   where id = p_application_id and user_id = v_uid;
  if not found then
    raise exception 'Loan not found.' using errcode = 'P0002';
  end if;
  if v_app.status <> 'disbursed' then
    raise exception 'This loan is not open for repayment.' using errcode = '22023';
  end if;

  select coalesce(sum(total_kobo - paid_kobo), 0) into v_outstanding
    from public.loan_repayment_schedules
   where application_id = p_application_id and status <> 'paid';

  if p_amount_kobo > v_outstanding then
    raise exception 'That is more than the outstanding balance.' using errcode = '22023';
  end if;

  if p_idempotency_key is not null and char_length(p_idempotency_key) > 100 then
    raise exception 'Invalid payment request.' using errcode = '22023';
  end if;

  if p_idempotency_key is not null then
    select * into v_existing
      from public.loan_repayment_intents
     where user_id = v_uid and idempotency_key = p_idempotency_key;

    if found then
      if v_existing.status = 'initiated' then
        intent_id := v_existing.id;
        reference := v_existing.reference;
        return next;
        return; -- RETURN NEXT does not exit a set-returning function
      end if;
      raise exception 'That payment request has already been used.' using errcode = '22023';
    end if;
  end if;

  v_reference := 'KD-RPY-' || replace(gen_random_uuid()::text, '-', '');

  insert into public.loan_repayment_intents
    (reference, application_id, user_id, amount_kobo, idempotency_key)
  values
    (v_reference, p_application_id, v_uid, p_amount_kobo, p_idempotency_key)
  returning id into v_id;

  perform app.log_audit(v_uid, null, 'repayment.initiated', 'loan_application', p_application_id::text,
    null,
    jsonb_build_object('intent_id', v_id, 'amount_kobo', p_amount_kobo, 'reference', v_reference),
    null, null, null);

  intent_id := v_id;
  reference := v_reference;
  return next;
end;
$$;

revoke all on function public.initiate_repayment(uuid, numeric, text) from public;
grant execute on function public.initiate_repayment(uuid, numeric, text) to authenticated;

create or replace function public.fail_repayment(
  p_intent_id uuid,
  p_failure_code text
)
returns void
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_intent public.loan_repayment_intents;
begin
  select * into v_intent from public.loan_repayment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'Repayment intent not found.' using errcode = 'P0002';
  end if;
  if v_intent.status = 'confirmed' then
    raise exception 'A confirmed repayment cannot be failed.' using errcode = '22023';
  end if;
  if v_intent.status = 'failed' then
    return;
  end if;

  update public.loan_repayment_intents
     set status = 'failed',
         failure_code = left(p_failure_code, 60)
   where id = p_intent_id;

  perform app.log_audit(v_intent.user_id, null, 'repayment.failed', 'loan_application',
    v_intent.application_id::text,
    jsonb_build_object('status', v_intent.status),
    jsonb_build_object('status', 'failed', 'failure_code', p_failure_code),
    null, null, null);
end;
$$;

revoke all on function public.fail_repayment(uuid, text) from public;
grant execute on function public.fail_repayment(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Confirm only after a server-side provider verification
-- ---------------------------------------------------------------------------

create or replace function public.confirm_repayment(
  p_intent_id uuid,
  p_provider_reference text,
  p_paid_kobo numeric,
  p_channel text default null,
  p_paid_at timestamptz default null
)
returns void
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_intent public.loan_repayment_intents;
  v_repayment_id uuid;
begin
  select * into v_intent from public.loan_repayment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'Repayment intent not found.' using errcode = 'P0002';
  end if;
  if v_intent.status = 'confirmed' then
    return; -- provider replays are harmless
  end if;
  if v_intent.status = 'failed' then
    raise exception 'This repayment attempt has failed.' using errcode = '22023';
  end if;
  if p_paid_kobo is null or p_paid_kobo <> v_intent.amount_kobo then
    raise exception 'The amount paid did not match the repayment request.' using errcode = '22023';
  end if;

  perform public.record_repayment(
    p_application_id => v_intent.application_id,
    p_amount_kobo => p_paid_kobo,
    p_provider_reference => p_provider_reference
  );

  select id into v_repayment_id
    from public.loan_repayments
   where provider = 'paystack' and provider_reference = p_provider_reference;

  update public.loan_repayment_intents
     set status = 'confirmed',
         provider_reference = p_provider_reference,
         channel = p_channel,
         confirmed_at = coalesce(p_paid_at, now()),
         loan_repayment_id = v_repayment_id
   where id = p_intent_id;

  perform app.log_audit(v_intent.user_id, null, 'repayment.confirmed', 'loan_application',
    v_intent.application_id::text,
    jsonb_build_object('status', v_intent.status),
    jsonb_build_object('status', 'confirmed', 'amount_kobo', p_paid_kobo,
                       'ledger_reference', p_provider_reference),
    'Verified repayment', null, null);
end;
$$;

revoke all on function public.confirm_repayment(uuid, text, numeric, text, timestamptz) from public;
grant execute on function public.confirm_repayment(uuid, text, numeric, text, timestamptz) to service_role;
