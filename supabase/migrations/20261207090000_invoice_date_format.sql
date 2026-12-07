-- How invoices print dates (MAR-103).
--
-- A practice chooses one of four date formats in Price list and tax; invoices print
-- their issue date, visit dates and line dates in it. The keys match
-- INVOICE_DATE_FORMATS in @kineo/shared (dates/display.ts). The default is how
-- invoices printed dates before the setting existed, so nothing changes until a
-- practice picks another.
--
-- A sent invoice keeps the format it was sent with (date_format), as it keeps its
-- number (display_number): the apps write it when sending, and the server fills it in
-- for an app build that doesn't. Invoices sent before this change keep null and
-- follow the practice's setting; they aren't backfilled.

alter table public.practice_settings add column invoice_date_format text not null
  default 'day_month_year'
  check (invoice_date_format in ('month_day_year', 'day_month_year', 'day_mon_year', 'iso'));

alter table public.invoices add column date_format text
  check (date_format is null
         or date_format in ('month_day_year', 'day_month_year', 'day_mon_year', 'iso'));

-- A draft has no fixed format yet; sending fixes it; after that it's locked.
create function public.invoices_date_format()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'draft' then
    if tg_op = 'UPDATE' and old.status <> 'draft' then
      -- Refused by invoices_status_and_tax (never back to draft); leave it be.
      return new;
    end if;
    new.date_format := null;
  elsif tg_op = 'INSERT' or old.status = 'draft' then
    if new.date_format is null then
      -- An app build that doesn't send the format: take the practice's.
      new.date_format := coalesce(
        (select settings.invoice_date_format from public.practice_settings settings
          where settings.owner_id = new.owner_id),
        'day_month_year'
      );
    end if;
  elsif new.date_format is distinct from old.date_format then
    raise exception 'An invoice''s date format can''t be changed once it''s sent.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger invoices_date_format
  before insert or update on public.invoices
  for each row execute function public.invoices_date_format();
