-- Patient field picker tests: practice custom fields and the email and phone rule
-- following the "contact" field. pgTAP, run by `pnpm test:db`. One transaction,
-- rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(11);

insert into public.practice_settings (id, owner_id) values
  ('00000000-0000-4000-8000-000000000111', 'user_test_fields');

select is(
  (select custom_fields from public.practice_settings where owner_id = 'user_test_fields'),
  '[]'::jsonb,
  'a new practice has no custom fields'
);

select lives_ok(
  $$update public.practice_settings
       set custom_fields = '[{"id": "00000000-0000-4000-8000-000000000701", "label": "Health card number", "show_on_invoice": true}]'
     where owner_id = 'user_test_fields'$$,
  'a custom field with a label and an invoice choice is saved'
);

select lives_ok(
  $$update public.practice_settings
       set custom_fields = to_jsonb('[{"id": "00000000-0000-4000-8000-000000000702", "label": "Referring doctor", "show_on_invoice": false}]'::text)
     where owner_id = 'user_test_fields'$$,
  'custom fields uploaded as JSON text are parsed'
);

select is(
  (select custom_fields -> 0 ->> 'label' from public.practice_settings where owner_id = 'user_test_fields'),
  'Referring doctor',
  'the parsed custom field is stored as jsonb'
);

select throws_ok(
  $$update public.practice_settings
       set custom_fields = '[{"id": "00000000-0000-4000-8000-000000000703", "label": " ", "show_on_invoice": false}]'
     where owner_id = 'user_test_fields'$$,
  '23514', null, 'a blank label is refused'
);

select throws_ok(
  $$update public.practice_settings
       set custom_fields = '[{"id": "00000000-0000-4000-8000-000000000704", "label": "Room", "show_on_invoice": false},
                             {"id": "00000000-0000-4000-8000-000000000705", "label": " room ", "show_on_invoice": true}]'
     where owner_id = 'user_test_fields'$$,
  '23514', null, 'the same label twice is refused'
);

select throws_ok(
  $$update public.practice_settings
       set custom_fields = '[{"id": "00000000-0000-4000-8000-000000000706", "label": "Room", "show_on_invoice": false, "value": "12"}]'
     where owner_id = 'user_test_fields'$$,
  '23514', null, 'an unknown key is refused'
);

select throws_ok(
  $$update public.practice_settings set custom_fields = 'null'::jsonb where owner_id = 'user_test_fields'$$,
  '23514', null, 'custom fields can''t be cleared with a JSON null'
);

select lives_ok(
  $$update public.practice_settings
       set patient_field_groups = '["reason", "child_parents", "contact", "date_of_birth", "room",
                                    "stay_dates", "care_level", "funding_source", "contacts", "custom"]'
     where owner_id = 'user_test_fields'$$,
  'date of birth and care level can be picked on their own, with every other field'
);

update public.practice_settings
   set patient_field_groups = '["reason", "custom"]'
 where owner_id = 'user_test_fields';

select lives_ok(
  $$insert into public.patients (owner_id, full_name) values ('user_test_fields', 'Only A Name')$$,
  'without the email and phone fields a new patient needs only a name'
);

update public.practice_settings
   set patient_field_groups = '["reason", "contact"]'
 where owner_id = 'user_test_fields';

select throws_ok(
  $$insert into public.patients (owner_id, full_name) values ('user_test_fields', 'No Details')$$,
  '23514', null, 'with the email and phone fields a new patient needs both'
);

select * from finish();
rollback;
