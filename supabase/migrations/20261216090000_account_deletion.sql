-- Deleting an account from inside the apps (App Store rule 5.1.1(v)).
--
-- The privacy policy promises: when you close your account, your practice is deleted
-- from the server 90 days later, and your Clerk sign-in with it. The 90 days let you
-- change your mind.
--
--   - request_account_deletion(): the signed-in practitioner asks to delete their
--     account. Returns the date their practice will be deleted. Asking again keeps
--     the first date.
--   - account_deletion_date(): that date, or null when no deletion is waiting. The
--     apps check it after sign-in and offer to keep the account.
--   - cancel_account_deletion(): keeps the account, until the sign-in is removed.
--   - purge_account(owner): run by the server's job (infra/account-deletion/
--     delete-due.sh), never by the apps. Removes every row the practitioner owns, in
--     every table with an owner_id column, then the request itself.
--
-- The job works in two steps, so nothing can be uploaded after the practice is gone:
--   1. once delete_after has passed, it removes the Clerk user (no new sign-ins or
--      tokens) and records signin_removed_at;
--   2. at least two hours later, when every token a device could still hold has
--      expired (Clerk's longest, the PowerSync template's, lasts at most an hour),
--      it removes the logos and calls purge_account.
--
-- Requests live in kineo_meta.account_deletions: PostgREST doesn't serve that schema,
-- so the apps reach them only through the three functions above, and the nightly
-- backup includes it.

-- infra/setup.sh creates kineo_meta before the migrations; the test database doesn't.
create schema if not exists kineo_meta;
revoke all on schema kineo_meta from public, anon, authenticated;

create table kineo_meta.account_deletions (
  owner_id text primary key check (owner_id <> ''),
  requested_at timestamptz not null default now(),
  delete_after timestamptz not null default now() + interval '90 days',
  -- Set by the job once the Clerk user is removed. From then on the account can't be
  -- kept, and purge_account may run two hours later.
  signin_removed_at timestamptz
);

comment on table kineo_meta.account_deletions is
  'Accounts waiting to be deleted: the Clerk user after delete_after, the practice two hours later.';

revoke all on kineo_meta.account_deletions from public, anon, authenticated;

create function public.request_account_deletion()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner text := public.requesting_owner_id();
  result timestamptz;
begin
  if owner is null then
    raise exception 'Sign in to delete your account.' using errcode = 'insufficient_privilege';
  end if;

  insert into kineo_meta.account_deletions (owner_id)
  values (owner)
  on conflict (owner_id) do nothing;

  select delete_after into result
    from kineo_meta.account_deletions
   where owner_id = owner;
  return result;
end;
$$;

create function public.account_deletion_date()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select delete_after
    from kineo_meta.account_deletions
   where owner_id = public.requesting_owner_id()
     and signin_removed_at is null;
$$;

create function public.cancel_account_deletion()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner text := public.requesting_owner_id();
begin
  if owner is null then
    raise exception 'Sign in to keep your account.' using errcode = 'insufficient_privilege';
  end if;

  -- Once the sign-in is removed the account is on its way out.
  delete from kineo_meta.account_deletions
   where owner_id = owner and signin_removed_at is null;
  if not found then
    raise exception 'There''s no account deletion to call off.' using errcode = 'no_data_found';
  end if;
  return true;
end;
$$;

revoke all on function public.request_account_deletion() from public, anon;
revoke all on function public.account_deletion_date() from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.account_deletion_date() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;

-- Removes everything `owner` has in the public schema, then their request. Returns how
-- many practice rows went. Refuses an owner whose sign-in wasn't removed at least two
-- hours ago, so a mistaken call can't remove a practice that might still be in use.
--
-- The invoice, visit and line locks (and the foreign keys between the practice's own
-- tables) would refuse deleting sent invoices and invoiced visits one by one, so the
-- triggers are paused for this transaction (session_replication_role = replica) while
-- every table with an owner_id column is emptied of this owner's rows. Logical
-- replication still sees the deletes, so PowerSync drops them from its copy. Storage
-- files (logos) are removed by the job through the Storage API beforehand, which also
-- removes their rows.
create function public.purge_account(owner text)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  table_name text;
  removed bigint := 0;
  count_now bigint;
begin
  if not exists (
    select 1 from kineo_meta.account_deletions
     where owner_id = owner
       and delete_after <= now()
       and signin_removed_at <= now() - interval '2 hours'
  ) then
    raise exception 'This account isn''t ready to be purged.' using errcode = 'check_violation';
  end if;

  set local session_replication_role = replica;
  for table_name in
    select c.table_name
      from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public'
       and c.column_name = 'owner_id'
       and t.table_type = 'BASE TABLE'
     order by c.table_name
  loop
    execute format('delete from public.%I where owner_id = $1', table_name) using owner;
    get diagnostics count_now = row_count;
    removed := removed + count_now;
  end loop;
  set local session_replication_role = origin;

  delete from kineo_meta.account_deletions where owner_id = owner;
  return removed;
end;
$$;

revoke all on function public.purge_account(text) from public, anon, authenticated;
