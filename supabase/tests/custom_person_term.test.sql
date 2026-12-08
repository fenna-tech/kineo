-- A practice's own word for people (MAR-140): both words or neither, trimmed, single
-- spaces, 1 to 30 characters.
-- pgTAP, run by `pnpm test:db`. One transaction, rolled back. Made-up data only.

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(11);

insert into public.practice_settings (owner_id, person_term) values ('user_test_w', 'resident');

-- 1. A practice starts without its own words.
select is((select person_term_singular from public.practice_settings where owner_id = 'user_test_w'),
  null, 'no words of its own to start');

-- 2. Both words are saved, and person_term stays for older apps.
select lives_ok(
  $$update public.practice_settings set person_term_singular = 'care recipient',
      person_term_plural = 'care recipients' where owner_id = 'user_test_w'$$,
  'both words are saved');
select is((select person_term from public.practice_settings where owner_id = 'user_test_w'),
  'resident', 'person_term is kept');

-- 3. Both or neither.
select throws_ok(
  $$update public.practice_settings set person_term_plural = null where owner_id = 'user_test_w'$$,
  '23514', null, 'one word without the other is refused');

-- 4–7. Tidy words only.
select throws_ok(
  $$update public.practice_settings set person_term_singular = '' where owner_id = 'user_test_w'$$,
  '23514', null, 'an empty word is refused');
select throws_ok(
  $$update public.practice_settings set person_term_singular = ' member' where owner_id = 'user_test_w'$$,
  '23514', null, 'an untrimmed word is refused');
select throws_ok(
  $$update public.practice_settings set person_term_singular = 'care  recipient' where owner_id = 'user_test_w'$$,
  '23514', null, 'double spaces are refused');
select throws_ok(
  $$update public.practice_settings set person_term_plural = repeat('m', 31) where owner_id = 'user_test_w'$$,
  '23514', null, 'more than 30 characters is refused');

-- 9–11. An older app that only changes person_term clears the words; a newer app
-- that changes both keeps what it sends.
update public.practice_settings set person_term_singular = 'member',
  person_term_plural = 'members' where owner_id = 'user_test_w';
update public.practice_settings set person_term = 'client' where owner_id = 'user_test_w';
select is((select person_term_singular from public.practice_settings where owner_id = 'user_test_w'),
  null, 'changing only person_term clears the words');
update public.practice_settings set person_term = 'patient', person_term_singular = 'member',
  person_term_plural = 'members' where owner_id = 'user_test_w';
select is((select person_term_plural from public.practice_settings where owner_id = 'user_test_w'),
  'members', 'changing person_term with the words keeps them');
update public.practice_settings set draft_day = 4 where owner_id = 'user_test_w';
select is((select person_term_singular from public.practice_settings where owner_id = 'user_test_w'),
  'member', 'other changes keep the words');

select * from finish();
rollback;
