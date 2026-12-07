-- Patient details hardening tests (MAR-73): whitespace-only values (tabs, line
-- breaks) count as blank, labels repeated with different outer whitespace are
-- refused, create_invoice refuses patient_details that aren't a list, and
-- create_invoice can't bill another practitioner's patient. pgTAP, run by
-- `pnpm test:db`. One transaction, rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(17);

-- UUID groups: …1xx patients, …2xx invoices, …5xx detail ids.
insert into public.patients (id, owner_id, full_name, email, phone) values
  ('00000000-0000-4000-8000-000000000101', 'user_test_a', 'Test Patient A', 'a@example.com', '604-555-0101'),
  ('00000000-0000-4000-8000-000000000102', 'user_test_b', 'Test Patient B', 'b@example.com', '604-555-0102');

-- Helpers ------------------------------------------------------------------------

select is(public.has_text(E' \t\r\n'), false, 'whitespace only has no text');
select is(public.has_text(E'\t a'), true, 'text with whitespace around it has text');
select is(public.trim_space(E'\t Room \r\n'), 'Room', 'trim_space strips every kind of outer whitespace');

-- Patients -----------------------------------------------------------------------

select throws_ok(
  $$insert into public.patients (owner_id, full_name, email, phone)
    values ('user_test_a', 'Tab Email', E'\t', '604-555-0103')$$,
  '23514', null,
  'a required patient with a tab for an email is refused'
);
select throws_ok(
  $$insert into public.patients (owner_id, full_name, email, phone)
    values ('user_test_a', 'Newline Phone', 'nl@example.com', E'\n')$$,
  '23514', null,
  'a required patient with a line break for a phone is refused'
);
select throws_ok(
  $$insert into public.patients (owner_id, full_name, email, phone, is_child, parent_names)
    values ('user_test_a', 'Tab Parent', 'p@example.com', '604-555-0104', true, '["\t\r\n"]')$$,
  '23514', null,
  'a required child whose only parent name is whitespace is refused'
);
select throws_ok(
  $$update public.patients
       set custom_details = '[{"id": "00000000-0000-4000-8000-000000000501",
                               "label": "\t", "value": "1", "show_on_invoice": false}]'
     where id = '00000000-0000-4000-8000-000000000101'$$,
  '23514', null,
  'a custom detail whose label is a tab is refused'
);
select throws_ok(
  $$update public.patients
       set custom_details = '[{"id": "00000000-0000-4000-8000-000000000501",
                               "label": "Room", "value": "\n", "show_on_invoice": false}]'
     where id = '00000000-0000-4000-8000-000000000101'$$,
  '23514', null,
  'a custom detail whose value is a line break is refused'
);
select throws_ok(
  $$update public.patients
       set custom_details = '[{"id": "00000000-0000-4000-8000-000000000501",
                               "label": "Room", "value": "1", "show_on_invoice": false},
                              {"id": "00000000-0000-4000-8000-000000000502",
                               "label": "\troom\n", "value": "2", "show_on_invoice": false}]'
     where id = '00000000-0000-4000-8000-000000000101'$$,
  '23514', null,
  'custom detail labels repeated with tabs or line breaks around them are refused'
);
select lives_ok(
  $$update public.patients
       set email = 'a.new@example.com',
           custom_details = '[{"id": "00000000-0000-4000-8000-000000000501",
                               "label": "Room", "value": "1", "show_on_invoice": false}]'
     where id = '00000000-0000-4000-8000-000000000101'$$,
  'ordinary details are still accepted'
);

-- Invoices -----------------------------------------------------------------------

select throws_ok(
  $$insert into public.invoices (owner_id, patient_id, number, patient_details)
    values ('user_test_a', '00000000-0000-4000-8000-000000000101', 90,
            '[{"id": "email", "label": "\t", "value": "a@example.com"}]')$$,
  '23514', null,
  'an invoice patient detail whose label is a tab is refused'
);
select throws_ok(
  $$insert into public.invoices (owner_id, patient_id, number, patient_details)
    values ('user_test_a', '00000000-0000-4000-8000-000000000101', 91,
            '[{"id": "\n", "label": "Email", "value": "a@example.com"}]')$$,
  '23514', null,
  'an invoice patient detail whose id is a line break is refused'
);

-- create_invoice ---------------------------------------------------------------------

-- Runs a query as `authenticated` with the given Clerk user ID and returns its
-- single value as text, or the SQLSTATE and message if it failed.
create function pg_temp.call_as(sub text, sql text)
returns text
language plpgsql
as $$
declare
  result text;
begin
  set local role authenticated;
  perform set_config(
    'request.jwt.claims', json_build_object('sub', sub, 'role', 'authenticated')::text, true
  );
  begin
    execute sql into result;
  exception when others then
    result := sqlstate || ': ' || sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return result;
end;
$$;

-- Creates invoice `id` as user A for `patient`, with no visits and the given p_billing.
create function pg_temp.create_billed(id text, patient text, billing text)
returns text
language sql
as $$
  select pg_temp.call_as('user_test_a', format(
    'select public.create_invoice(%L, %L, null, 0, %L::uuid[], %L, %L::jsonb)',
    id, patient, '{}', '2026-12-06T10:00:00Z', billing));
$$;

select is(
  pg_temp.create_billed('00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000101', '{"patient_details": {}}'),
  '23514: Patient details on an invoice must be a list.',
  'refuses patient_details sent as an object'
);
select is(
  pg_temp.create_billed('00000000-0000-4000-8000-000000000202',
    '00000000-0000-4000-8000-000000000101', '{"patient_details": 5}'),
  '23514: Patient details on an invoice must be a list.',
  'refuses patient_details sent as a number'
);
select matches(
  pg_temp.create_billed('00000000-0000-4000-8000-000000000203',
    '00000000-0000-4000-8000-000000000101', '{"patient_details": null}'),
  '^[0-9]+$',
  'still accepts patient_details sent as JSON null'
);
select matches(
  pg_temp.create_billed('00000000-0000-4000-8000-000000000204',
    '00000000-0000-4000-8000-000000000102', '{}'),
  '^23503: ',
  'refuses to bill another practitioner''s patient'
);
select is(
  (select count(*)::int from public.invoices
    where id in ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000202',
                 '00000000-0000-4000-8000-000000000204')),
  0, 'none of the refused invoices were saved'
);

select * from finish();
rollback;
