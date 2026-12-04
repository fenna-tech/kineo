-- Practice profile tests (MAR-76): practice settings for the profile, patients'
-- profile_details, note templates, structured visit notes, JSON-text uploads,
-- and the profile-dependent details rule for new patients. pgTAP, run by
-- `pnpm test:db`. One transaction, rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(50);

-- UUID groups: …1xx settings, …2xx patients, …3xx templates, …4xx visits,
-- …5xx invoices, …6xx contact ids.
insert into public.practice_settings (id, owner_id) values
  ('00000000-0000-4000-8000-000000000101', 'user_test_physio');
insert into public.practice_settings (id, owner_id, patient_field_groups, billing_payers, invoice_frequency) values
  ('00000000-0000-4000-8000-000000000102', 'user_test_care',
   '["room", "stay_dates", "funding_source", "contacts", "custom"]', '["family", "funder"]', 'monthly');

-- Practice settings ----------------------------------------------------------------

select is(
  (select row(practice_type, person_term, patient_field_groups, billing_payers,
              invoice_frequency, draft_day, onboarded_at)::text
     from public.practice_settings where owner_id = 'user_test_physio'),
  row('physio', null::text, null::jsonb, '["patient"]'::jsonb, 'per_visit', 1, null::timestamptz)::text,
  'a new practice is a physio clinic billed per visit to the patient, not yet onboarded'
);

select throws_ok(
  $$update public.practice_settings set practice_type = 'dentist' where owner_id = 'user_test_physio'$$,
  '23514', null, 'an unknown practice type is refused'
);

select throws_ok(
  $$update public.practice_settings set person_term = 'customer' where owner_id = 'user_test_physio'$$,
  '23514', null, 'an unknown word for people is refused'
);

select throws_ok(
  $$update public.practice_settings set billing_payers = '[]' where owner_id = 'user_test_physio'$$,
  '23514', null, 'at least one payer is needed'
);

select throws_ok(
  $$update public.practice_settings set billing_payers = '["family", "family"]' where owner_id = 'user_test_physio'$$,
  '23514', null, 'a payer can be listed once'
);

select throws_ok(
  $$update public.practice_settings set billing_payers = '["insurer"]' where owner_id = 'user_test_physio'$$,
  '23514', null, 'an unknown payer is refused'
);

select throws_ok(
  $$update public.practice_settings set patient_field_groups = '["room", "shoe_size"]' where owner_id = 'user_test_physio'$$,
  '23514', null, 'an unknown patient field group is refused'
);

select lives_ok(
  $$update public.practice_settings set patient_field_groups = '[]' where owner_id = 'user_test_physio'$$,
  'every patient field group can be turned off'
);

select throws_ok(
  $$update public.practice_settings set draft_day = 29 where owner_id = 'user_test_physio'$$,
  '23514', null, 'drafts are made on day 1 to 28'
);

select throws_ok(
  $$update public.practice_settings set invoice_frequency = 'weekly' where owner_id = 'user_test_physio'$$,
  '23514', null, 'an unknown invoice frequency is refused'
);

update public.practice_settings
   set billing_payers = to_jsonb('["patient", "facility"]'::text),
       patient_field_groups = to_jsonb('["room", "contacts"]'::text)
 where owner_id = 'user_test_physio';
select is(
  (select row(billing_payers, patient_field_groups)::text
     from public.practice_settings where owner_id = 'user_test_physio'),
  row('["patient", "facility"]'::jsonb, '["room", "contacts"]'::jsonb)::text,
  'JSON text uploads are stored as jsonb'
);

update public.practice_settings set patient_field_groups = 'null'::jsonb where owner_id = 'user_test_physio';
select is(
  (select patient_field_groups from public.practice_settings where owner_id = 'user_test_physio'),
  null,
  'a JSON null goes back to the profile''s default fields'
);

-- New patients: email and phone are needed only with the contact fields ---------------------------------

select lives_ok(
  $$insert into public.patients (id, owner_id, full_name)
    values ('00000000-0000-4000-8000-000000000201', 'user_test_care', 'Margaret Example')$$,
  'a practice without the email and phone fields adds a person with only their name'
);

select throws_ok(
  $$insert into public.patients (owner_id, full_name) values ('user_test_physio', 'No Details')$$,
  '23514', null, 'a practice with the default fields still needs an email and phone on a new patient'
);

select throws_ok(
  $$insert into public.patients (owner_id, full_name) values ('user_test_no_settings', 'No Details')$$,
  '23514', null, 'a practice without settings yet needs an email and phone'
);

-- Patient profile details ------------------------------------------------------------

select is(
  (select profile_details from public.patients where id = '00000000-0000-4000-8000-000000000201'),
  '{}'::jsonb,
  'profile details start empty'
);

select lives_ok(
  $$update public.patients set profile_details = '{
      "room": "12", "wing": "East", "admitted_on": "2024-03-14", "stay": "long_term",
      "care_level": "Complex care", "date_of_birth": "1938-07-03",
      "funding_source": "Health authority subsidy",
      "monthly_rate_cents": 164250, "monthly_rate_label": "Client contribution",
      "contacts": [
        {"id": "00000000-0000-4000-8000-000000000601", "name": "Sam Example",
         "relationship": "Daughter", "phone": "604-555-0119",
         "email": "sam@example.com", "poa": true, "bill_to": true},
        {"id": "00000000-0000-4000-8000-000000000602", "name": "Robin Example",
         "relationship": "Son"}
      ]}'
    where id = '00000000-0000-4000-8000-000000000201'$$,
  'a resident''s room, stay, rate and contacts are saved'
);

select throws_ok(
  $$update public.patients set profile_details = '{"shoe_size": "9"}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'an unknown detail is refused'
);

select throws_ok(
  $$update public.patients set profile_details = '{"admitted_on": "2024-02-30"}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'an impossible date is refused'
);

select throws_ok(
  $$update public.patients set profile_details = '{"admitted_on": "2024-03-14", "discharged_on": "2024-03-01"}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a discharge before admission is refused'
);

select throws_ok(
  $$update public.patients set profile_details = '{"stay": "weekend"}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'an unknown stay type is refused'
);

select throws_ok(
  $$update public.patients set profile_details = '{"monthly_rate_cents": -5}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a negative monthly rate is refused'
);

select throws_ok(
  $$update public.patients set profile_details = '{"monthly_rate_cents": 12.5}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a monthly rate is whole cents'
);

select throws_ok(
  $$update public.patients set profile_details = '{"contacts": [
      {"id": "00000000-0000-4000-8000-000000000601", "name": "A", "bill_to": true},
      {"id": "00000000-0000-4000-8000-000000000602", "name": "B", "bill_to": true}]}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'only one contact can be billed'
);

select throws_ok(
  $$update public.patients set profile_details = '{"contacts": [
      {"id": "00000000-0000-4000-8000-000000000601", "name": "A", "email": "not-an-email"}]}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a contact''s email must look like one'
);

select throws_ok(
  $$update public.patients set profile_details = '{"contacts": [
      {"id": "00000000-0000-4000-8000-000000000601", "name": "  "}]}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a contact needs a name'
);

update public.patients
   set profile_details = to_jsonb('{"room": "7"}'::text)
 where id = '00000000-0000-4000-8000-000000000201';
select is(
  (select profile_details from public.patients where id = '00000000-0000-4000-8000-000000000201'),
  '{"room": "7"}'::jsonb,
  'a JSON text upload of profile details is stored as jsonb'
);

-- Note templates ---------------------------------------------------------------------

select lives_ok(
  $$insert into public.note_templates (id, owner_id, name, description, sections, is_default) values
    ('00000000-0000-4000-8000-000000000301', 'user_test_care', 'Daily care note',
     'Mood, meals, mobility, care tasks',
     '[{"id": "mood", "label": "Mood", "kind": "choice", "options": ["Settled", "Anxious", "Low"]},
       {"id": "care", "label": "Personal care", "kind": "multi", "options": ["Wash", "Oral care"]},
       {"id": "notes", "label": "Notes", "kind": "text", "hint": "Anything else"}]',
     true)$$,
  'a template with choice, multi and text sections is saved'
);

select throws_ok(
  $$insert into public.note_templates (owner_id, name, sections) values
    ('user_test_care', 'Bad', '[{"id": "mood", "label": "Mood", "kind": "choice", "options": ["Only one"]}]')$$,
  '23514', null, 'a choice needs at least two options'
);

select throws_ok(
  $$insert into public.note_templates (owner_id, name, sections) values
    ('user_test_care', 'Bad', '[{"id": "s", "label": "S", "kind": "text"}, {"id": "s", "label": "S again", "kind": "text"}]')$$,
  '23514', null, 'section ids are unique within a template'
);

select throws_ok(
  $$insert into public.note_templates (owner_id, name, sections) values
    ('user_test_care', 'Bad', '[{"id": "s", "label": "S", "kind": "text", "options": ["a", "b"]}]')$$,
  '23514', null, 'a text section has no options'
);

select throws_ok(
  $$insert into public.note_templates (owner_id, name, is_default) values ('user_test_care', 'Second default', true)$$,
  '23505', null, 'only one template is the default'
);

select lives_ok(
  $$insert into public.note_templates (id, owner_id, name, sections) values
    ('00000000-0000-4000-8000-000000000302', 'user_test_care', 'Incident report',
     to_jsonb('[{"id": "what", "label": "What happened", "kind": "text"}]'::text))$$,
  'a JSON text upload of sections is accepted'
);

select throws_ok(
  $$delete from public.note_templates where id = '00000000-0000-4000-8000-000000000302'$$,
  '23514', null, 'templates are archived, not deleted'
);

-- Structured visit notes --------------------------------------------------------------

insert into public.invoices (id, owner_id, patient_id, number) values
  ('00000000-0000-4000-8000-000000000501', 'user_test_care', '00000000-0000-4000-8000-000000000201', 1);
insert into public.invoice_lines (owner_id, invoice_id, name, unit_price_cents, quantity) values
  ('user_test_care', '00000000-0000-4000-8000-000000000501', 'Monthly care', 485000, 1);

select lives_ok(
  $$insert into public.visits (id, owner_id, patient_id, visit_date, note, template_id, sections, invoice_id) values
    ('00000000-0000-4000-8000-000000000401', 'user_test_care', '00000000-0000-4000-8000-000000000201',
     '2026-11-20', 'Mood: Settled', '00000000-0000-4000-8000-000000000301',
     '{"mood": ["Settled"], "notes": "Walked to the lounge."}',
     '00000000-0000-4000-8000-000000000501')$$,
  'a note written from a template keeps its sections'
);

select throws_ok(
  $$update public.visits set sections = '{"mood": 3}' where id = '00000000-0000-4000-8000-000000000401'$$,
  '23514', null, 'a section value is text or a list of options'
);

select throws_ok(
  $$update public.visits set sections = '{"Not An Id": "x"}' where id = '00000000-0000-4000-8000-000000000401'$$,
  '23514', null, 'section keys are template section ids'
);

insert into public.note_templates (id, owner_id, name, sections) values
  ('00000000-0000-4000-8000-000000000398', 'user_test_physio', 'Other practice''s template', '[]');
select throws_ok(
  $$update public.visits set template_id = '00000000-0000-4000-8000-000000000398'
     where id = '00000000-0000-4000-8000-000000000401'$$,
  '23503', null, 'a visit can''t use a template another practice owns'
);

select throws_ok(
  $$update public.visits set template_id = '00000000-0000-4000-8000-000000000399'
     where id = '00000000-0000-4000-8000-000000000401'$$,
  '23503', null, 'a visit can only use one of its owner''s templates'
);

update public.visits set sections = to_jsonb('{"notes": "Settled night."}'::text)
 where id = '00000000-0000-4000-8000-000000000401';
select is(
  (select sections from public.visits where id = '00000000-0000-4000-8000-000000000401'),
  '{"notes": "Settled night."}'::jsonb,
  'a JSON text upload of sections is stored as jsonb'
);

update public.invoices set status = 'sent', sent_at = now() where id = '00000000-0000-4000-8000-000000000501';
update public.invoices set status = 'paid', paid_at = now() where id = '00000000-0000-4000-8000-000000000501';

select throws_ok(
  $$update public.visits set sections = '{"notes": "Changed after payment"}'
     where id = '00000000-0000-4000-8000-000000000401'$$,
  '23514', null, 'a note''s sections lock once its invoice is paid'
);

select throws_ok(
  $$update public.visits set template_id = null where id = '00000000-0000-4000-8000-000000000401'$$,
  '23514', null, 'a note''s template locks once its invoice is paid'
);

-- Malformed values are refused cleanly (a check violation, never a cast error
-- that could echo the value back) ----------------------------------------------

select throws_ok(
  $$update public.patients set profile_details = '{"admitted_on": "2024-02-30", "discharged_on": "2024-03-01"}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'an impossible stay date is refused as invalid, not as a cast error'
);

select throws_ok(
  $$update public.patients set profile_details =
     '{"contacts": [{"id": "00000000-0000-4000-8000-000000000603", "name": "A", "bill_to": "x"}]}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a contact''s bill-to that isn''t true or false is refused as invalid'
);

select throws_ok(
  $$update public.patients set profile_details = '{"contacts": ["Not an object"]}'
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'a contact that isn''t an object is refused as invalid'
);

select throws_ok(
  $$update public.patients set profile_details = 'null'::jsonb
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '23514', null, 'profile details can''t be cleared with a JSON null'
);

select throws_ok(
  $$update public.practice_settings set billing_payers = to_jsonb('null'::text) where owner_id = 'user_test_physio'$$,
  '23514', null, 'billing payers can''t be cleared with a JSON null upload'
);

select throws_ok(
  $$update public.patients set profile_details = to_jsonb('{"room": "12'::text)
     where id = '00000000-0000-4000-8000-000000000201'$$,
  '22P02', 'This value isn''t valid JSON.',
  'a malformed JSON text upload is refused without echoing it'
);

insert into public.invoices (id, owner_id, patient_id, number) values
  ('00000000-0000-4000-8000-000000000502', 'user_test_care', '00000000-0000-4000-8000-000000000201', 2);

select lives_ok(
  $$insert into public.invoice_lines (owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('user_test_care', '00000000-0000-4000-8000-000000000502', 'November 2026 accommodation', 485000, 1, '2026-11')$$,
  'a monthly line can carry the month it bills'
);

select throws_ok(
  $$insert into public.invoice_lines (owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('user_test_care', '00000000-0000-4000-8000-000000000502', 'Bad month', 100, 1, '2026-13')$$,
  '23514', null, 'a billing month that isn''t YYYY-MM is refused'
);

select * from finish();
rollback;
