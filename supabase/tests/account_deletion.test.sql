-- Deleting an account: a practitioner can ask for it, see the date and change their
-- mind until the sign-in is removed; nobody else can see or touch their request; only
-- the server's job can purge, only once the 90 days are up and the sign-in has been
-- gone for two hours, and then every row the practitioner owns is gone (sent invoices
-- and invoiced visits included) while other practices are untouched.
-- pgTAP, run by `pnpm test:db`. One transaction, rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

-- Runs one statement as the given practitioner; returns its first value, or
-- 'sqlstate: message' if it raised.
create function pg_temp.call_as(sub text, sql text)
returns text
language plpgsql
as $$
declare
  result text;
begin
  set local role authenticated;
  perform set_config('request.jwt.claims',
    json_build_object('sub', sub, 'role', 'authenticated')::text, true);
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

-- Two practices, each with a patient, a sent invoice with a line, and its visit.
insert into public.profiles (owner_id, full_name) values
  ('user_test_a', 'Test Practitioner A'),
  ('user_test_b', 'Test Practitioner B');
insert into public.patients (id, owner_id, full_name, email, phone) values
  ('00000000-0000-4000-8000-000000000101', 'user_test_a', 'Test Patient A', 'a@example.com', '604-555-0100'),
  ('00000000-0000-4000-8000-000000000102', 'user_test_b', 'Test Patient B', 'b@example.com', '604-555-0101');
insert into public.invoices (id, owner_id, patient_id, number) values
  ('00000000-0000-4000-8000-000000000201', 'user_test_a', '00000000-0000-4000-8000-000000000101', 1),
  ('00000000-0000-4000-8000-000000000202', 'user_test_b', '00000000-0000-4000-8000-000000000102', 1);
insert into public.visits (id, owner_id, patient_id, visit_date, note, invoice_id) values
  ('00000000-0000-4000-8000-000000000401', 'user_test_a', '00000000-0000-4000-8000-000000000101',
   '2026-11-01', 'Made-up note.', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000402', 'user_test_b', '00000000-0000-4000-8000-000000000102',
   '2026-11-01', 'Made-up note.', '00000000-0000-4000-8000-000000000202');
insert into public.invoice_lines (id, owner_id, invoice_id, name, unit_price_cents, quantity) values
  ('00000000-0000-4000-8000-000000000301', 'user_test_a', '00000000-0000-4000-8000-000000000201', 'Visit', 9000, 1),
  ('00000000-0000-4000-8000-000000000302', 'user_test_b', '00000000-0000-4000-8000-000000000202', 'Visit', 9000, 1);
update public.invoices set status = 'sent', sent_at = now()
  where id in ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000202');

-- Who can call what ----------------------------------------------------------------

select ok(
  has_function_privilege('authenticated', 'public.request_account_deletion()', 'execute')
    and has_function_privilege('authenticated', 'public.account_deletion_date()', 'execute')
    and has_function_privilege('authenticated', 'public.cancel_account_deletion()', 'execute'),
  'a signed-in practitioner can ask, check and cancel'
);
select ok(
  not has_function_privilege('anon', 'public.request_account_deletion()', 'execute')
    and not has_function_privilege('anon', 'public.account_deletion_date()', 'execute')
    and not has_function_privilege('anon', 'public.cancel_account_deletion()', 'execute'),
  'nobody signed out can'
);
select ok(
  not has_function_privilege('authenticated', 'public.purge_account(text)', 'execute')
    and not has_function_privilege('anon', 'public.purge_account(text)', 'execute'),
  'the apps can never purge'
);
select ok(
  not has_table_privilege('authenticated', 'kineo_meta.account_deletions', 'select')
    and not has_table_privilege('authenticated', 'kineo_meta.account_deletions', 'insert')
    and not has_table_privilege('authenticated', 'kineo_meta.account_deletions', 'delete'),
  'the apps can''t read or change the requests table directly'
);

-- Asking, checking and changing your mind ------------------------------------------

select is(
  pg_temp.call_as('user_test_a', 'select public.account_deletion_date()'),
  null,
  'no deletion is waiting at first'
);
select ok(
  pg_temp.call_as('user_test_a', 'select public.request_account_deletion()')::timestamptz
    between now() + interval '90 days' - interval '1 minute' and now() + interval '90 days' + interval '1 minute',
  'asking sets the deletion 90 days from now'
);
update kineo_meta.account_deletions set delete_after = '2027-03-16 12:00+00'
  where owner_id = 'user_test_a';
select is(
  pg_temp.call_as('user_test_a', 'select public.request_account_deletion()')::timestamptz,
  '2027-03-16 12:00+00'::timestamptz,
  'asking again keeps the first date'
);
select is(
  pg_temp.call_as('user_test_a', 'select public.account_deletion_date()')::timestamptz,
  '2027-03-16 12:00+00'::timestamptz,
  'the practitioner sees their date'
);
select is(
  pg_temp.call_as('user_test_b', 'select public.account_deletion_date()'),
  null,
  'another practitioner doesn''t see it'
);
select is(
  pg_temp.call_as('user_test_b', 'select public.cancel_account_deletion()'),
  'P0002: There''s no account deletion to call off.',
  'another practitioner can''t cancel it'
);
select is(
  pg_temp.call_as('', 'select public.request_account_deletion()'),
  '42501: Sign in to delete your account.',
  'a token without a user can''t ask'
);
select is(
  pg_temp.call_as('user_test_a', 'select public.cancel_account_deletion()'),
  'true',
  'the practitioner can keep their account'
);
select is(
  pg_temp.call_as('user_test_a', 'select public.account_deletion_date()'),
  null,
  'after keeping it, no deletion is waiting'
);

-- Purging -------------------------------------------------------------------------

do $$ begin perform pg_temp.call_as('user_test_a', 'select public.request_account_deletion()'); end $$;
select throws_ok(
  $$select public.purge_account('user_test_a')$$,
  '23514', 'This account isn''t ready to be purged.',
  'an account isn''t purged before its 90 days are up'
);
select throws_ok(
  $$select public.purge_account('user_test_b')$$,
  '23514', 'This account isn''t ready to be purged.',
  'an account that never asked can''t be purged'
);

update kineo_meta.account_deletions set delete_after = now() - interval '1 minute'
  where owner_id = 'user_test_a';
select throws_ok(
  $$select public.purge_account('user_test_a')$$,
  '23514', 'This account isn''t ready to be purged.',
  'a due account isn''t purged while its sign-in still exists'
);
update kineo_meta.account_deletions set signin_removed_at = now() - interval '1 hour'
  where owner_id = 'user_test_a';
select throws_ok(
  $$select public.purge_account('user_test_a')$$,
  '23514', 'This account isn''t ready to be purged.',
  'nor within two hours of removing the sign-in, while a token could still be valid'
);
select is(
  pg_temp.call_as('user_test_a', 'select public.account_deletion_date()'),
  null,
  'once the sign-in is removed, no date is offered to keep'
);
select is(
  pg_temp.call_as('user_test_a', 'select public.cancel_account_deletion()'),
  'P0002: There''s no account deletion to call off.',
  'and the account can''t be kept'
);

update kineo_meta.account_deletions set signin_removed_at = now() - interval '2 hours'
  where owner_id = 'user_test_a';
select is(
  public.purge_account('user_test_a'),
  5::bigint,
  'two hours after the sign-in went, the practice is purged: profile, patient, invoice, line and visit'
);
select is(
  (select current_setting('session_replication_role')),
  'origin',
  'triggers are back on after the purge'
);

create function pg_temp.rows_for(owner text)
returns bigint
language plpgsql
as $$
declare
  table_name text;
  total bigint := 0;
  n bigint;
begin
  for table_name in
    select c.table_name from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public' and c.column_name = 'owner_id' and t.table_type = 'BASE TABLE'
  loop
    execute format('select count(*) from public.%I where owner_id = $1', table_name)
      into n using owner;
    total := total + n;
  end loop;
  return total;
end;
$$;
select is(pg_temp.rows_for('user_test_a'), 0::bigint, 'nothing of the purged practice is left');
select is(pg_temp.rows_for('user_test_b'), 5::bigint, 'the other practice is untouched');
select is(
  (select count(*)::int from kineo_meta.account_deletions where owner_id = 'user_test_a'),
  0,
  'the request is gone too, so nothing of the account is left'
);

select * from finish();
rollback;
