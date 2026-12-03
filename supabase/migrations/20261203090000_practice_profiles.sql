-- Practice profiles (redesign, MAR-76): the kind of practice (physio or rehab
-- clinic, care home, support worker) and what it sets.
--
--   practice_settings  practice_type, person_term (what people are called),
--                      patient_field_groups (which patient fields show),
--                      billing_payers, invoice_frequency, draft_day, onboarded_at
--   patients           profile_details: one jsonb object for the fields a profile
--                      adds (room, wing, admission and discharge dates, stay, care
--                      level, date of birth, funding source, monthly rate, contacts).
--                      No per-profile tables (owner decision, 2 Dec 2026).
--   note_templates     starting points for notes: sections, choice lists, or free text
--   visits             template_id and sections: the structured note, if any.
--                      `note` stays the full text, so search and older app versions
--                      keep working.
--
-- The profile only changes words, visible fields, templates and invoice defaults;
-- every feature stays available whichever profile is chosen.
--
-- As in 20261120090000_patient_information.sql, apps store jsonb locally as JSON
-- text and upload it as a JSON string, so the *_jsonb_from_text triggers parse
-- string payloads back into real jsonb before the CHECK constraints run.
--
-- Shapes (snake_case keys):
--   practice_settings.patient_field_groups  null (the profile's defaults) or
--     ["reason", "child_parents", "contact", "custom", "room", "stay_dates",
--      "funding_source", "contacts"] (each at most once)
--   practice_settings.billing_payers  ["patient" | "family" | "funder" | "facility"], 1–4, unique
--   patients.profile_details  {
--     "room": text <= 20, "wing": text <= 40, "admitted_on": "YYYY-MM-DD",
--     "discharged_on": "YYYY-MM-DD", "stay": "long_term" | "respite",
--     "care_level": text <= 60, "date_of_birth": "YYYY-MM-DD",
--     "funding_source": text <= 200, "monthly_rate_cents": integer >= 0,
--     "monthly_rate_label": text <= 80,
--     "contacts": [{"id": uuid, "name": text 1–200, "relationship": text <= 80,
--                   "phone": text <= 40, "email": text <= 254,
--                   "poa": bool, "bill_to": bool}] (up to 6, at most one bill_to)
--   }  (every key optional)
--   note_templates.sections  [{"id": text 1–40, "label": text 1–80, "hint": text <= 200,
--     "kind": "text" | "choice" | "multi", "options": [text 1–40, ...] (choice and
--     multi only, 2–8)}] (up to 12, ids unique)
--   visits.sections  null or {"<section id>": text <= 10000 | [text <= 40, ...] (<= 8)}
--     (up to 12 keys)

-- Validation ----------------------------------------------------------------

-- An ISO calendar date ("YYYY-MM-DD") that Postgres accepts.
create function public.is_iso_date(value text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if value is null or value !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  perform value::date;
  return true;
exception
  when others then
    return false;
end;
$$;

-- An array of unique strings, each from `allowed`, with between min_len and max_len entries.
create function public.string_set_valid(p jsonb, allowed text[], min_len integer, max_len integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) < min_len or jsonb_array_length(p) > max_len then false
    when jsonb_array_length(p) = 0 then true
    else coalesce((
      select bool_and(jsonb_typeof(e) = 'string' and (e #>> '{}') = any (allowed))
             and count(distinct e #>> '{}') = count(*)
        from jsonb_array_elements(p) as e
    ), false)
  end;
$$;

-- One contact (family member, POA, agency worker) on a patient.
create function public.patient_contact_valid(c jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- CASE guards each step, so a malformed value returns false instead of raising
  -- an error that could echo the value back.
  select case
    when c is null or jsonb_typeof(c) <> 'object' then false
    else coalesce(
    (select bool_and(k in ('id', 'name', 'relationship', 'phone', 'email', 'poa', 'bill_to'))
           from jsonb_object_keys(c) as k)
    and jsonb_typeof(c -> 'id') = 'string'
    and (c ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and jsonb_typeof(c -> 'name') = 'string'
    and btrim(c ->> 'name') <> ''
    and char_length(c ->> 'name') <= 200
    and (not c ? 'relationship'
         or (jsonb_typeof(c -> 'relationship') = 'string' and char_length(c ->> 'relationship') <= 80))
    and (not c ? 'phone'
         or (jsonb_typeof(c -> 'phone') = 'string' and char_length(c ->> 'phone') <= 40))
    and (not c ? 'email'
         or (jsonb_typeof(c -> 'email') = 'string'
             and char_length(c ->> 'email') <= 254
             and (btrim(c ->> 'email') = '' or btrim(c ->> 'email') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')))
    and (not c ? 'poa' or jsonb_typeof(c -> 'poa') = 'boolean')
    and (not c ? 'bill_to' or jsonb_typeof(c -> 'bill_to') = 'boolean'),
    false
  )
  end;
$$;

-- A text value at most `max_len` characters long, or the key is absent.
create function public.optional_text_valid(d jsonb, key text, max_len integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not d ? key
    or (jsonb_typeof(d -> key) = 'string' and char_length(d ->> key) <= max_len);
$$;

-- An ISO date, or the key is absent.
create function public.optional_date_valid(d jsonb, key text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not d ? key
    or (jsonb_typeof(d -> key) = 'string' and public.is_iso_date(d ->> key));
$$;

create function public.patient_profile_details_valid(d jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when d is null or jsonb_typeof(d) <> 'object' then false
    else coalesce(
    coalesce((
      select bool_and(k in (
               'room', 'wing', 'admitted_on', 'discharged_on', 'stay', 'care_level',
               'date_of_birth', 'funding_source', 'monthly_rate_cents',
               'monthly_rate_label', 'contacts'))
        from jsonb_object_keys(d) as k
    ), true)
    and public.optional_text_valid(d, 'room', 20)
    and public.optional_text_valid(d, 'wing', 40)
    and public.optional_date_valid(d, 'admitted_on')
    and public.optional_date_valid(d, 'discharged_on')
    and (not (d ? 'admitted_on' and d ? 'discharged_on')
         or case
           when public.is_iso_date(d ->> 'admitted_on') and public.is_iso_date(d ->> 'discharged_on')
             then (d ->> 'discharged_on')::date >= (d ->> 'admitted_on')::date
           else false
         end)
    and (not d ? 'stay' or (d ->> 'stay') in ('long_term', 'respite'))
    and public.optional_text_valid(d, 'care_level', 60)
    and public.optional_date_valid(d, 'date_of_birth')
    and public.optional_text_valid(d, 'funding_source', 200)
    and (not d ? 'monthly_rate_cents'
         or (jsonb_typeof(d -> 'monthly_rate_cents') = 'number'
             and (d ->> 'monthly_rate_cents') ~ '^\d{1,12}$'))
    and public.optional_text_valid(d, 'monthly_rate_label', 80)
    and (not d ? 'contacts'
         or case
           when jsonb_typeof(d -> 'contacts') <> 'array' then false
           when jsonb_array_length(d -> 'contacts') > 6 then false
           else coalesce((
             select bool_and(public.patient_contact_valid(c))
                    and count(distinct lower(c ->> 'id')) = count(*)
                    and count(*) filter (where c -> 'bill_to' = 'true'::jsonb) <= 1
               from jsonb_array_elements(d -> 'contacts') as c
           ), true)
         end),
    false
  )
  end;
$$;

-- One section of a note template.
create function public.note_template_section_valid(s jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when s is null or jsonb_typeof(s) <> 'object' then false
    else coalesce(
    (select bool_and(k in ('id', 'label', 'hint', 'kind', 'options'))
           from jsonb_object_keys(s) as k)
    and jsonb_typeof(s -> 'id') = 'string'
    and (s ->> 'id') ~ '^[a-z0-9_-]{1,40}$'
    and jsonb_typeof(s -> 'label') = 'string'
    and btrim(s ->> 'label') <> ''
    and char_length(s ->> 'label') <= 80
    and public.optional_text_valid(s, 'hint', 200)
    and (s ->> 'kind') in ('text', 'choice', 'multi')
    and case
      when (s ->> 'kind') = 'text' then not s ? 'options'
      when jsonb_typeof(s -> 'options') is distinct from 'array' then false
      when jsonb_array_length(s -> 'options') not between 2 and 8 then false
      else (select bool_and(jsonb_typeof(o) = 'string'
                            and btrim(o #>> '{}') <> ''
                            and char_length(o #>> '{}') <= 40)
                   and count(distinct lower(btrim(o #>> '{}'))) = count(*)
              from jsonb_array_elements(s -> 'options') as o)
    end,
    false
  )
  end;
$$;

create function public.note_template_sections_valid(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'array' then false
    when jsonb_array_length(p) > 12 then false
    when jsonb_array_length(p) = 0 then true
    else coalesce((
      select bool_and(public.note_template_section_valid(s))
             and count(distinct s ->> 'id') = count(*)
        from jsonb_array_elements(p) as s
    ), false)
  end;
$$;

-- The values of a structured note: text for a text section, a list of picked
-- options for a choice or multi section.
create function public.visit_sections_valid(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null then true
    when jsonb_typeof(p) <> 'object' then false
    else coalesce((
      select count(*) <= 12
             and bool_and(
               k ~ '^[a-z0-9_-]{1,40}$'
               and case jsonb_typeof(v)
                 when 'string' then char_length(v #>> '{}') <= 10000
                 when 'array' then jsonb_array_length(v) <= 8
                   and coalesce((
                     select bool_and(jsonb_typeof(o) = 'string' and char_length(o #>> '{}') <= 40)
                       from jsonb_array_elements(v) as o
                   ), true)
                 else false
               end)
        from jsonb_each(p) as e (k, v)
    ), true)
  end;
$$;

-- Parse a JSON text upload into jsonb. A malformed payload raises a short
-- error without the usual "JSON data, line 1: ..." detail, which would echo
-- patient or note text back.
create function public.jsonb_from_json_text(v jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  return (v #>> '{}')::jsonb;
exception
  when others then
    raise exception 'This value isn''t valid JSON.' using errcode = 'invalid_text_representation';
end;
$$;

-- Practice settings -----------------------------------------------------------

alter table public.practice_settings
  add column practice_type text not null default 'physio'
    check (practice_type in ('physio', 'care_home', 'support_worker')),
  add column person_term text
    check (person_term is null or person_term in ('patient', 'resident', 'client')),
  add column patient_field_groups jsonb,
  add column billing_payers jsonb not null default '["patient"]'::jsonb,
  add column invoice_frequency text not null default 'per_visit'
    check (invoice_frequency in ('per_visit', 'monthly', 'fortnightly')),
  add column draft_day integer not null default 1 check (draft_day between 1 and 28),
  add column onboarded_at timestamptz;

alter table public.practice_settings
  add constraint practice_settings_patient_field_groups_valid
    check (
      patient_field_groups is null
      or public.string_set_valid(
        patient_field_groups,
        array['reason', 'child_parents', 'contact', 'custom', 'room', 'stay_dates',
              'funding_source', 'contacts'],
        0, 8)
    ),
  add constraint practice_settings_billing_payers_valid
    check (public.string_set_valid(
      billing_payers, array['patient', 'family', 'funder', 'facility'], 1, 4));

-- Practices that already use Kineō are physio clinics and have set up already, so
-- they skip onboarding. New practices see it until they finish it.
update public.practice_settings set onboarded_at = now() where onboarded_at is null;

create function public.practice_settings_jsonb_from_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.patient_field_groups) = 'string' then
    new.patient_field_groups := public.jsonb_from_json_text(new.patient_field_groups);
  end if;
  if jsonb_typeof(new.patient_field_groups) = 'null' then
    new.patient_field_groups := null;
  end if;
  if jsonb_typeof(new.billing_payers) = 'string' then
    new.billing_payers := public.jsonb_from_json_text(new.billing_payers);
  end if;
  return new;
end;
$$;

create trigger practice_settings_jsonb_from_text
  before insert or update on public.practice_settings
  for each row execute function public.practice_settings_jsonb_from_text();

-- Patients --------------------------------------------------------------------

alter table public.patients
  add column profile_details jsonb not null default '{}'::jsonb;

alter table public.patients
  add constraint patients_profile_details_valid
    check (public.patient_profile_details_valid(profile_details));

-- Extends 20261120090000's trigger with profile_details.
create or replace function public.patients_jsonb_from_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.parent_names) = 'string' then
    new.parent_names := public.jsonb_from_json_text(new.parent_names);
  end if;
  if jsonb_typeof(new.custom_details) = 'string' then
    new.custom_details := public.jsonb_from_json_text(new.custom_details);
  end if;
  if jsonb_typeof(new.profile_details) = 'string' then
    new.profile_details := public.jsonb_from_json_text(new.profile_details);
  end if;
  return new;
end;
$$;

-- New patients of a physio clinic must have an email and phone (20261120090000).
-- A care home or support worker adds a person with only their name ("Only the name
-- is needed now"), so the rule follows the practice's profile. A practice without
-- a settings row yet is a physio clinic.
create or replace function public.patients_details_required_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.details_required := coalesce((
    select practice_type = 'physio'
      from public.practice_settings
     where owner_id = new.owner_id
  ), true);
  return new;
end;
$$;

-- Note templates --------------------------------------------------------------

create table public.note_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null check (btrim(owner_id) <> ''),
  name text not null check (btrim(name) <> '' and char_length(name) <= 80),
  -- A short line under the name, e.g. "Mood, meals, mobility, care tasks".
  description text not null default '' check (char_length(description) <= 200),
  sections jsonb not null default '[]'::jsonb,
  is_default boolean not null default false,
  position integer not null default 0 check (position >= 0),
  -- Templates are archived, not deleted, so notes written from them keep their link.
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint note_templates_sections_valid check (public.note_template_sections_valid(sections)),
  -- Lets visits require a template with the same owner.
  unique (id, owner_id)
);

create index note_templates_owner_id_idx on public.note_templates (owner_id);
-- At most one default template per practitioner.
create unique index note_templates_one_default_per_owner
  on public.note_templates (owner_id) where is_default and archived_at is null;

create function public.note_templates_jsonb_from_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.sections) = 'string' then
    new.sections := public.jsonb_from_json_text(new.sections);
  end if;
  return new;
end;
$$;

create trigger note_templates_jsonb_from_text
  before insert or update on public.note_templates
  for each row execute function public.note_templates_jsonb_from_text();

create function public.note_templates_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Archive a note template instead of deleting it.'
    using errcode = 'check_violation';
end;
$$;

create trigger note_templates_no_delete
  before delete on public.note_templates
  for each row execute function public.note_templates_no_delete();

-- Visits ------------------------------------------------------------------------

alter table public.visits
  add column template_id uuid,
  add column sections jsonb;

alter table public.visits
  add constraint visits_template_same_owner
    foreign key (template_id, owner_id) references public.note_templates (id, owner_id),
  add constraint visits_sections_valid check (public.visit_sections_valid(sections));

create index visits_template_id_idx on public.visits (template_id);

create function public.visits_jsonb_from_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.sections) = 'string' then
    new.sections := public.jsonb_from_json_text(new.sections);
  end if;
  if jsonb_typeof(new.sections) = 'null' then
    new.sections := null;
  end if;
  return new;
end;
$$;

create trigger visits_jsonb_from_text
  before insert or update on public.visits
  for each row execute function public.visits_jsonb_from_text();

-- A note, with its sections and template, locks once its invoice is paid
-- (extends 20261113090000_invoice_locks.sql).
create or replace function public.visits_note_locked_once_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.note is distinct from old.note
      or new.sections is distinct from old.sections
      or new.template_id is distinct from old.template_id)
    and old.invoice_id is not null
    and (select status from public.invoices where id = old.invoice_id) = 'paid' then
    raise exception 'Notes can''t be changed once an invoice is paid.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger visits_note_locked_once_paid on public.visits;
create trigger visits_note_locked_once_paid
  before update of note, sections, template_id on public.visits
  for each row execute function public.visits_note_locked_once_paid();

-- Row-level security, as in 20261111222421_row_level_security.sql ------------------

alter table public.note_templates enable row level security;
alter table public.note_templates alter column owner_id set default public.requesting_owner_id();
revoke all on public.note_templates from anon;

create policy note_templates_select_own on public.note_templates for select to authenticated
  using (owner_id = (select public.requesting_owner_id()));
create policy note_templates_insert_own on public.note_templates for insert to authenticated
  with check (owner_id = (select public.requesting_owner_id()));
create policy note_templates_update_own on public.note_templates for update to authenticated
  using (owner_id = (select public.requesting_owner_id()))
  with check (owner_id = (select public.requesting_owner_id()));
create policy note_templates_delete_own on public.note_templates for delete to authenticated
  using (owner_id = (select public.requesting_owner_id()));

-- Offline copies on every device (infra/powersync/sync-config.yaml lists it too).
alter publication powersync add table public.note_templates;

-- The validators read no tables, but keep them off the anon API like own_row_id.
revoke execute on function
  public.is_iso_date(text),
  public.string_set_valid(jsonb, text[], integer, integer),
  public.patient_contact_valid(jsonb),
  public.optional_text_valid(jsonb, text, integer),
  public.optional_date_valid(jsonb, text),
  public.patient_profile_details_valid(jsonb),
  public.note_template_section_valid(jsonb),
  public.note_template_sections_valid(jsonb),
  public.visit_sections_valid(jsonb),
  public.jsonb_from_json_text(jsonb)
  from public, anon;
grant execute on function
  public.is_iso_date(text),
  public.string_set_valid(jsonb, text[], integer, integer),
  public.patient_contact_valid(jsonb),
  public.optional_text_valid(jsonb, text, integer),
  public.optional_date_valid(jsonb, text),
  public.patient_profile_details_valid(jsonb),
  public.note_template_section_valid(jsonb),
  public.note_template_sections_valid(jsonb),
  public.visit_sections_valid(jsonb),
  public.jsonb_from_json_text(jsonb)
  to authenticated, service_role;
