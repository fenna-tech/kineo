-- Invoice date format tests (MAR-103): the setting allows exactly the four formats
-- the apps offer, defaulting to how invoices printed dates before; a sent invoice
-- keeps the format it was sent with, and a draft has none.
-- pgTAP, run by `pnpm test:db`. One transaction, rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(13);

insert into public.patients (id, owner_id, full_name, email, phone) values
  ('00000000-0000-4000-8000-0000000000d1', 'user_test_d', 'Test Patient Date', 'test@example.com', '604-555-0100');
insert into public.practice_settings (owner_id) values ('user_test_d');

-- 1. The default is the format invoices printed before the setting.
select is((select invoice_date_format from public.practice_settings where owner_id = 'user_test_d'),
  'day_month_year', 'the default is 6 December 2026');

-- 2–3. Only the offered formats.
select lives_ok(
  $$update public.practice_settings set invoice_date_format = 'day_mon_year' where owner_id = 'user_test_d'$$,
  'an offered format is saved');
select throws_ok(
  $$update public.practice_settings set invoice_date_format = 'dd/mm/yyyy' where owner_id = 'user_test_d'$$,
  '23514', null, 'any other format is refused');

insert into public.invoices (id, owner_id, patient_id, number) values
  ('00000000-0000-4000-8000-0000000002d1', 'user_test_d', '00000000-0000-4000-8000-0000000000d1', 1),
  ('00000000-0000-4000-8000-0000000002d2', 'user_test_d', '00000000-0000-4000-8000-0000000000d1', 2);
insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity) values
  ('00000000-0000-4000-8000-0000000003d1', 'user_test_d', '00000000-0000-4000-8000-0000000002d1', 'Treatment', 9500, 1),
  ('00000000-0000-4000-8000-0000000003d2', 'user_test_d', '00000000-0000-4000-8000-0000000002d2', 'Treatment', 9500, 1);

-- 4. A draft has no fixed format, even if an app sends one.
update public.invoices set date_format = 'iso' where id = '00000000-0000-4000-8000-0000000002d1';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  null, 'a draft has no saved format');

-- 5. A format the apps never offer is refused on an invoice too.
select throws_ok(
  $$update public.invoices set status = 'sent', sent_at = now(), date_format = 'long'
     where id = '00000000-0000-4000-8000-0000000002d1'$$,
  '23514', null, 'an invoice only takes an offered format');

-- 6. Sending keeps the format the app sent.
update public.invoices set status = 'sent', sent_at = now(), date_format = 'iso'
 where id = '00000000-0000-4000-8000-0000000002d1';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  'iso', 'sending saves the format');

-- 7. An app that doesn't send it gets the practice's.
update public.invoices set status = 'sent', sent_at = now()
 where id = '00000000-0000-4000-8000-0000000002d2';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d2'),
  'day_mon_year', 'the server fills in the practice''s format');

-- 8–9. Once sent, the format stays, whatever the settings say later.
select throws_ok(
  $$update public.invoices set date_format = 'month_day_year' where id = '00000000-0000-4000-8000-0000000002d1'$$,
  '23514', 'An invoice''s date format can''t be changed once it''s sent.', 'a sent format is locked');
update public.practice_settings set invoice_date_format = 'day_month_year' where owner_id = 'user_test_d';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  'iso', 'changing the setting leaves a sent invoice alone');

-- 10–12. Paying, undoing the payment and cancelling keep it too.
update public.invoices set status = 'paid', paid_at = now()
 where id = '00000000-0000-4000-8000-0000000002d1';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  'iso', 'paid keeps the format');
update public.invoices set status = 'sent', paid_at = null
 where id = '00000000-0000-4000-8000-0000000002d1';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  'iso', 'undoing the payment keeps the format');
update public.invoices set status = 'cancelled', cancelled_at = now(), cancelled_visit_dates = '[]'
 where id = '00000000-0000-4000-8000-0000000002d1';
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d1'),
  'iso', 'cancelling keeps the format');

-- 13. An invoice made already sent (as the seed does) gets the practice's format.
insert into public.invoices (id, owner_id, patient_id, number, status, sent_at) values
  ('00000000-0000-4000-8000-0000000002d3', 'user_test_d', '00000000-0000-4000-8000-0000000000d1',
   3, 'sent', now());
select is((select date_format from public.invoices where id = '00000000-0000-4000-8000-0000000002d3'),
  'day_month_year', 'an invoice saved as sent gets the practice''s format');

select * from finish();
rollback;
