-- Patient field picker (owner decision, 4 Dec 2026): practices no longer pick a kind
-- of practice. They tick the patient fields they need and can add their own fields.
--
--   practice_settings.custom_fields  [{"id": uuid, "label": text 1–80,
--     "show_on_invoice": bool}] (up to 20, labels unique ignoring case and outer
--     spaces). Each one shows as a detail on every patient (patients.custom_details),
--     with show_on_invoice as its starting choice.
--
-- practice_type stays, unused by the apps, so older app versions keep working.
-- Existing practices keep what they see: a null person_term or patient_field_groups
-- (meaning "the profile's default") becomes that default written out.
-- Date of birth and care level become their own choices ("date_of_birth",
-- "care_level"); they used to come with stay dates and room. Practices that had
-- those groups get the new ones too, so nobody loses a field.
-- "custom" stays a valid value for older app versions; the apps now always show
-- one-off details.
-- Email and phone are required on new patients only when "contact" is ticked
-- (null groups mean the default, which includes it).

create function public.practice_custom_fields_valid(d jsonb)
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
                 and (select bool_and(k in ('id', 'label', 'show_on_invoice'))
                        from jsonb_object_keys(e) as k)
                 and jsonb_typeof(e -> 'id') = 'string'
                 and (e ->> 'id') ~ '^[0-9a-fA-F-]{36}$'
                 and jsonb_typeof(e -> 'label') = 'string'
                 and btrim(e ->> 'label') <> ''
                 and char_length(e ->> 'label') <= 80
                 and jsonb_typeof(e -> 'show_on_invoice') = 'boolean',
                 false
               )
             )
             and count(distinct lower(btrim(e ->> 'label'))) = count(*)
             and count(distinct lower(e ->> 'id')) = count(*)
        from jsonb_array_elements(d) as e
    ), false)
  end;
$$;

alter table public.practice_settings
  add column custom_fields jsonb not null default '[]'::jsonb;

alter table public.practice_settings
  add constraint practice_settings_custom_fields_valid
    check (public.practice_custom_fields_valid(custom_fields));

-- Apps upload jsonb as a JSON string (see 20261203090000_practice_profiles.sql).
create or replace function public.practice_settings_jsonb_from_text()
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
  if jsonb_typeof(new.custom_fields) = 'string' then
    new.custom_fields := public.jsonb_from_json_text(new.custom_fields);
  end if;
  return new;
end;
$$;

alter table public.practice_settings
  drop constraint practice_settings_patient_field_groups_valid,
  add constraint practice_settings_patient_field_groups_valid
    check (
      patient_field_groups is null
      or public.string_set_valid(
        patient_field_groups,
        array['reason', 'child_parents', 'contact', 'date_of_birth', 'room', 'stay_dates',
              'care_level', 'funding_source', 'contacts', 'custom'],
        0, 10)
    );

-- Write out each practice's current defaults, so nothing changes for anyone.
update public.practice_settings
   set person_term = case practice_type
         when 'care_home' then 'resident'
         when 'support_worker' then 'client'
         else 'patient'
       end
 where person_term is null;

update public.practice_settings
   set patient_field_groups = case practice_type
         when 'care_home' then '["room", "stay_dates", "funding_source", "contacts", "custom"]'
         when 'support_worker' then '["reason", "contact", "contacts", "custom"]'
         else '["reason", "child_parents", "contact", "custom"]'
       end::jsonb
 where patient_field_groups is null;

update public.practice_settings
   set patient_field_groups = patient_field_groups || '["care_level"]'::jsonb
 where patient_field_groups ? 'room' and not patient_field_groups ? 'care_level';

update public.practice_settings
   set patient_field_groups = patient_field_groups || '["date_of_birth"]'::jsonb
 where patient_field_groups ? 'stay_dates' and not patient_field_groups ? 'date_of_birth';

create or replace function public.patients_details_required_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.details_required := coalesce((
    select coalesce(patient_field_groups ? 'contact', true)
      from public.practice_settings
     where owner_id = new.owner_id
  ), true);
  return new;
end;
$$;
