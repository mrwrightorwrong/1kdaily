-- Hardening · 01 — zero-value ledger lines, messaging RLS
--
-- 1. Fee-free loans and interest-free repayments could never post: the ledger
--    required every line to be positive, so a zero processing fee or zero
--    interest line aborted the whole transaction. Zero lines are now omitted
--    (they carry no accounting meaning) while at least two non-zero lines are
--    still required, so the balance invariant is unchanged.
-- 2. Messaging tables carried no grants for clients, but RLS was off. Enabling
--    it is defence in depth: even a future accidental grant cannot expose them.

create or replace function app.post_transaction(
  p_reference text,
  p_kind text,
  p_description text,
  p_entries jsonb,
  p_metadata jsonb default null,
  p_reverses uuid default null
)
returns uuid
language plpgsql security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_id uuid;
  v_entry jsonb;
  v_account uuid;
  v_direction text;
  v_amount numeric;
  v_posted integer := 0;
begin
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'A ledger transaction needs at least two entries' using errcode = '22023';
  end if;

  insert into public.ledger_transactions (reference, kind, description, metadata, reverses_transaction_id)
  values (p_reference, p_kind, p_description, p_metadata, p_reverses)
  returning id into v_id;

  for v_entry in select * from jsonb_array_elements(p_entries)
  loop
    v_direction := v_entry ->> 'direction';
    v_amount := (v_entry ->> 'amount_kobo')::numeric;

    if v_direction not in ('debit', 'credit') then
      raise exception 'Invalid entry direction %', v_direction using errcode = '22023';
    end if;
    if v_amount is null or v_amount < 0 then
      raise exception 'Entry amount cannot be negative' using errcode = '22023';
    end if;
    if v_amount = 0 then
      continue; -- a zero line is omitted, not posted
    end if;

    select id into v_account
      from public.financial_accounts
     where code = (v_entry ->> 'account_code');

    if v_account is null then
      raise exception 'Unknown account code %', v_entry ->> 'account_code' using errcode = '22023';
    end if;

    insert into public.ledger_entries (transaction_id, account_id, direction, amount_kobo)
    values (v_id, v_account, v_direction, v_amount);

    v_posted := v_posted + 1;
  end loop;

  if v_posted < 2 then
    raise exception 'A ledger transaction needs at least two non-zero entries' using errcode = '22023';
  end if;

  return v_id;
end;
$$;

revoke all on function app.post_transaction(text, text, text, jsonb, jsonb, uuid) from public;

alter table public.sms_templates enable row level security;
alter table public.sms_messages enable row level security;
alter table public.sms_attempts enable row level security;
alter table public.notification_deliveries enable row level security;

drop policy if exists sms_templates_read on public.sms_templates;
create policy sms_templates_read on public.sms_templates for select to authenticated
  using (true);
