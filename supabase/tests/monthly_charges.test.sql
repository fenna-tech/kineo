-- One monthly charge per person per month (MAR-96): the server refuses a second
-- care-home monthly line (billing_month) for the same patient and month on any of
-- their invoices that isn't cancelled, as when two devices run the monthly invoices
-- step before syncing. pgTAP, run by `pnpm test:db`. One transaction, rolled back.
-- Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(12);

-- UUID groups: …1xx patients, …2xx invoices, …3xx invoice lines.
insert into public.patients (id, owner_id, full_name, email, phone) values
  ('00000000-0000-4000-8000-000000000101', 'user_test_care', 'Resident One', 'one@example.com', '604-555-0101'),
  ('00000000-0000-4000-8000-000000000102', 'user_test_care', 'Resident Two', 'two@example.com', '604-555-0102'),
  ('00000000-0000-4000-8000-000000000103', 'user_test_care', 'Resident Three', 'three@example.com', '604-555-0103');

-- Resident one has two drafts (as when each device started its own); resident two one
-- draft; resident three a cancelled invoice that billed October, and a new draft.
insert into public.invoices (id, owner_id, patient_id, number) values
  ('00000000-0000-4000-8000-000000000201', 'user_test_care', '00000000-0000-4000-8000-000000000101', 1),
  ('00000000-0000-4000-8000-000000000202', 'user_test_care', '00000000-0000-4000-8000-000000000101', 2),
  ('00000000-0000-4000-8000-000000000203', 'user_test_care', '00000000-0000-4000-8000-000000000102', 3),
  ('00000000-0000-4000-8000-000000000204', 'user_test_care', '00000000-0000-4000-8000-000000000103', 4),
  ('00000000-0000-4000-8000-000000000205', 'user_test_care', '00000000-0000-4000-8000-000000000103', 5);

insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month) values
  ('00000000-0000-4000-8000-000000000301', 'user_test_care', '00000000-0000-4000-8000-000000000204',
   'October 2026 care', 485000, 1, '2026-10');
update public.invoices set status = 'sent', sent_at = now()
  where id = '00000000-0000-4000-8000-000000000204';
update public.invoices set status = 'cancelled', cancelled_at = now(), cancelled_visit_dates = '[]'::jsonb
  where id = '00000000-0000-4000-8000-000000000204';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"user_test_care","role":"authenticated"}', true);

-- The first device's upload ------------------------------------------------------------

select lives_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000311', 'user_test_care', '00000000-0000-4000-8000-000000000201',
            'November 2026 care', 485000, 1, '2026-11')$$,
  'the first monthly line for a person and month is accepted'
);

-- The second device's upload -----------------------------------------------------------

select throws_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000312', 'user_test_care', '00000000-0000-4000-8000-000000000201',
            'November 2026 care', 485000, 1, '2026-11')$$,
  '23514',
  'The monthly charge for November 2026 is already on an invoice for this person, so it wasn''t added again.',
  'a second line for the same month on the same draft is refused'
);

select throws_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000313', 'user_test_care', '00000000-0000-4000-8000-000000000202',
            'November care (rate changed)', 500000, 1, '2026-11')$$,
  '23514',
  'The monthly charge for November 2026 is already on an invoice for this person, so it wasn''t added again.',
  'a second line for the same month on another of the person''s drafts is refused, whatever its name'
);

select is(
  (select count(*)::int from public.invoice_lines l
     join public.invoices i on i.id = l.invoice_id
    where i.patient_id = '00000000-0000-4000-8000-000000000101' and l.billing_month = '2026-11'),
  1,
  'the person is charged for November once'
);

-- What is still allowed ----------------------------------------------------------------

select lives_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000314', 'user_test_care', '00000000-0000-4000-8000-000000000201',
            'December 2026 care', 485000, 1, '2026-12')$$,
  'the same person''s next month is accepted'
);

select lives_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000315', 'user_test_care', '00000000-0000-4000-8000-000000000203',
            'November 2026 care', 485000, 1, '2026-11')$$,
  'another person''s line for the same month is accepted'
);

select lives_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity) values
    ('00000000-0000-4000-8000-000000000316', 'user_test_care', '00000000-0000-4000-8000-000000000201',
     'Treatment', 9000, 1),
    ('00000000-0000-4000-8000-000000000317', 'user_test_care', '00000000-0000-4000-8000-000000000201',
     'Treatment', 9000, 1)$$,
  'lines that aren''t monthly charges are never limited'
);

select lives_ok(
  $$insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity, billing_month)
    values ('00000000-0000-4000-8000-000000000318', 'user_test_care', '00000000-0000-4000-8000-000000000205',
            'October 2026 care', 485000, 1, '2026-10')$$,
  'a month whose invoice was cancelled can be billed again'
);

select lives_ok(
  $$update public.invoice_lines set invoice_id = '00000000-0000-4000-8000-000000000202'
     where id = '00000000-0000-4000-8000-000000000314'$$,
  'a monthly line can move to another of the person''s drafts'
);

select lives_ok(
  $$update public.invoice_lines set quantity = 2
     where id = '00000000-0000-4000-8000-000000000311'$$,
  'a monthly line can still be edited on its draft'
);

-- Changing a line into a duplicate -----------------------------------------------------

select throws_ok(
  $$update public.invoice_lines set billing_month = '2026-11'
     where id = '00000000-0000-4000-8000-000000000314'$$,
  '23514',
  'The monthly charge for November 2026 is already on an invoice for this person, so it wasn''t added again.',
  'a line can''t be changed to a month the person was already charged for'
);

select throws_ok(
  $$update public.invoice_lines set invoice_id = '00000000-0000-4000-8000-000000000201'
     where id = '00000000-0000-4000-8000-000000000315'$$,
  '23514',
  null,
  'a monthly line can''t be moved onto another person''s invoice that already has that month'
);

select * from finish();
rollback;
