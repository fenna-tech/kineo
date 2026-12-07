-- Patient details hardening (MAR-73).
--
-- Single-argument btrim() strips only spaces, so a direct API write of a tab, line
-- break or other whitespace-only value passed the server's "not blank" checks but
-- failed the apps' `.trim().min(1)` on read. These checks now treat any whitespace
-- as blank, as String.prototype.trim does in the apps:
--   patient_has_parent_name, patient_custom_details_valid,
--   invoice_patient_details_valid, patients_email_valid and
--   patients_details_required_complete.
--
-- create_invoice (as in 20261206090000_create_invoice_without_visits.sql) now
-- refuses a billing -> 'patient_details' that is neither missing, JSON null, an
-- array nor a JSON string, instead of quietly saving no details.

-- Whitespace helpers ------------------------------------------------------------

-- Whether `t` has any character that isn't whitespace.
create function public.has_text(t text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(t ~ '[^[:space:]]', false);
$$;

-- `t` without leading or trailing whitespace of any kind.
create function public.trim_space(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(t, '^[[:space:]]+|[[:space:]]+$', '', 'g');
$$;

-- Validation (as in 20261120090000 and 20261120100000, whitespace-aware) ---------

create or replace function public.patient_has_parent_name(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    else coalesce((
      select bool_or(
               jsonb_typeof(e) = 'string'
               and public.has_text(e #>> '{}')
             )
        from jsonb_array_elements(p) as e
    ), false)
  end;
$$;

create or replace function public.patient_custom_details_valid(d jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when d is null or jsonb_typeof(d) <> 'array' then false
    when jsonb_array_length(d) = 0 then true
    when jsonb_array_length(d) > 20 then false
    else coalesce((
      select bool_and(
               coalesce(
                 jsonb_typeof(e) = 'object'
                 and jsonb_typeof(e -> 'id') = 'string'
                 and (e ->> 'id') ~ '^[0-9a-fA-F-]{36}$'
                 and jsonb_typeof(e -> 'label') = 'string'
                 and public.has_text(e ->> 'label')
                 and char_length(e ->> 'label') <= 80
                 and jsonb_typeof(e -> 'value') = 'string'
                 and public.has_text(e ->> 'value')
                 and char_length(e ->> 'value') <= 500
                 and jsonb_typeof(e -> 'show_on_invoice') = 'boolean',
                 false
               )
             )
             and count(distinct lower(public.trim_space(e ->> 'label'))) = count(*)
             and count(distinct lower(e ->> 'id')) = count(*)
        from jsonb_array_elements(d) as e
    ), false)
  end;
$$;

create or replace function public.invoice_patient_details_valid(d jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when d is null or jsonb_typeof(d) <> 'array' then false
    when jsonb_array_length(d) = 0 then true
    when jsonb_array_length(d) > 23 then false
    else coalesce((
      select bool_and(
               coalesce(
                 jsonb_typeof(e) = 'object'
                 and jsonb_typeof(e -> 'id') = 'string'
                 and public.has_text(e ->> 'id')
                 and jsonb_typeof(e -> 'label') = 'string'
                 and public.has_text(e ->> 'label')
                 and char_length(e ->> 'label') <= 80
                 and jsonb_typeof(e -> 'value') = 'string'
                 and char_length(e ->> 'value') <= 500,
                 false
               )
             )
        from jsonb_array_elements(d) as e
    ), false)
  end;
$$;

-- CREATE OR REPLACE doesn't recheck rows already saved; check them now so a bad
-- row fails this migration instead of a later update.
alter table public.patients
  drop constraint patients_custom_details_valid,
  add constraint patients_custom_details_valid
    check (public.patient_custom_details_valid(custom_details)),
  drop constraint patients_email_valid,
  add constraint patients_email_valid
    check (char_length(email) <= 254
           and (not public.has_text(email)
                or public.trim_space(email) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  drop constraint patients_details_required_complete,
  add constraint patients_details_required_complete
    check (not details_required
           or (public.has_text(email) and public.has_text(phone)
               and (not is_child or public.patient_has_parent_name(parent_names))));

alter table public.invoices
  drop constraint invoices_patient_details_valid,
  add constraint invoices_patient_details_valid
    check (public.invoice_patient_details_valid(patient_details));

-- create_invoice ------------------------------------------------------------------

create or replace function public.create_invoice(
  p_id uuid,
  p_patient_id uuid,
  p_number integer,
  p_tax_rate_basis_points integer,
  p_visit_ids uuid[],
  p_created_at timestamptz,
  p_billing jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner text := public.requesting_owner_id();
  invoice_number integer;
  start_number integer;
  matched integer;
  billing jsonb := coalesce(p_billing, '{}'::jsonb);
  details jsonb;
  copied_patient_details jsonb;
  funding_id uuid;
begin
  if owner is null then
    raise exception 'Sign in to create invoices.' using errcode = 'insufficient_privilege';
  end if;

  -- One invoice creation at a time per practitioner, so two calls can't pick the
  -- same number.
  perform pg_advisory_xact_lock(hashtextextended('kineo.create_invoice:' || owner, 0));

  -- Already created (a retry after the first call's reply was lost): nothing to do.
  select number into invoice_number from public.invoices where id = p_id;
  if found then
    return invoice_number;
  end if;

  start_number := coalesce(
    (select invoice_number_start from public.practice_settings where owner_id = owner), 1
  );
  invoice_number := p_number;
  if invoice_number is null or invoice_number < start_number
    or exists (select 1 from public.invoices where owner_id = owner and number = invoice_number) then
    -- The next free number: one more than the highest, and at least the starting number.
    select greatest(coalesce(max(number), 0) + 1, start_number) into invoice_number
      from public.invoices where owner_id = owner;
  end if;

  details := case
    when jsonb_typeof(billing -> 'bill_to_details') = 'string'
      then (billing ->> 'bill_to_details')::jsonb
    when jsonb_typeof(billing -> 'bill_to_details') = 'array'
      then billing -> 'bill_to_details'
    -- Missing or JSON null (an app with nothing to send).
    else '[]'::jsonb
  end;
  copied_patient_details := case
    when jsonb_typeof(billing -> 'patient_details') = 'string'
      then (billing ->> 'patient_details')::jsonb
    when jsonb_typeof(billing -> 'patient_details') = 'array'
      then billing -> 'patient_details'
    -- Missing or JSON null (an app with nothing to send).
    when coalesce(jsonb_typeof(billing -> 'patient_details'), 'null') = 'null'
      then '[]'::jsonb
    else null
  end;
  if copied_patient_details is null then
    raise exception 'Patient details on an invoice must be a list.'
      using errcode = 'check_violation';
  end if;
  -- Keep the link only to one of this patient's own fundings (another device may
  -- have removed it meanwhile); the copied details stay either way.
  funding_id := nullif(billing ->> 'patient_funding_id', '')::uuid;
  if funding_id is not null and not exists (
    select 1 from public.patient_fundings
     where id = funding_id and owner_id = owner and patient_id = p_patient_id
  ) then
    funding_id := null;
  end if;

  insert into public.invoices
    (id, owner_id, patient_id, number, status, tax_enabled, tax_rate_basis_points,
     bill_to_kind, bill_to_name, bill_to_address, bill_to_funding_name,
     patient_funding_id, bill_to_details, patient_details, created_at, updated_at)
  values
    (p_id, owner, p_patient_id, invoice_number, 'draft', false, p_tax_rate_basis_points,
     coalesce(billing ->> 'bill_to_kind', 'patient'),
     coalesce(
       billing ->> 'bill_to_name',
       (select full_name from public.patients where id = p_patient_id and owner_id = owner),
       ''
     ),
     coalesce(billing ->> 'bill_to_address', ''),
     coalesce(billing ->> 'bill_to_funding_name', ''),
     funding_id,
     details,
     copied_patient_details,
     p_created_at, p_created_at);

  -- Every visit must be this practitioner's, for this patient, and not on another
  -- invoice; otherwise nothing is saved.
  update public.visits
     set invoice_id = p_id, updated_at = p_created_at
   where id = any(p_visit_ids)
     and owner_id = owner
     and patient_id = p_patient_id
     and invoice_id is null;
  get diagnostics matched = row_count;

  if matched <> (select count(distinct v) from unnest(p_visit_ids) as v) then
    raise exception 'One of these visits is already on another invoice, or no longer exists.'
      using errcode = 'check_violation';
  end if;

  return invoice_number;
end;
$$;
