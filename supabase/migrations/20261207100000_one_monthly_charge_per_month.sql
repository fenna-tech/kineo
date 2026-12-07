-- One monthly charge per person per month (MAR-96).
--
-- The monthly run (PracticeWriter.runMonthlyInvoices) skips a person whose invoice
-- already has a line for the month, but it checks the device's local copy. Two devices
-- that run it before syncing each other's changes would both add the month's line, and
-- the person would be billed twice. The server now refuses a monthly line
-- (billing_month set) when another line for the same patient and month is already on
-- one of their invoices that isn't cancelled. The losing device's upload is refused
-- with a check violation (23514), so both apps show this message and PowerSync puts
-- back the server's copy. A cancelled invoice voids its charge, as on the device, so
-- that month can be billed again.
--
-- A trigger rather than a unique index, because the patient is on the invoice, not the
-- line. A transaction-scoped advisory lock on (owner, patient, month) makes two uploads
-- that arrive at the same moment take turns, so both can't pass the check. Existing
-- rows aren't checked: the migration can't fail on data already on the server.

create function public.one_monthly_charge_per_month()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  line_patient uuid;
  line_status text;
begin
  if new.billing_month is null then
    return new;
  end if;

  select patient_id, status into line_patient, line_status
    from public.invoices
   where id = new.invoice_id and owner_id = new.owner_id;

  -- No invoice visible (the foreign key or row-level security refuses the row), or a
  -- cancelled one (its charge is void): nothing to check.
  if line_patient is null or line_status = 'cancelled' then
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      'monthly-charge:' || new.owner_id || ':' || line_patient::text || ':' || new.billing_month,
      0
    )
  );

  if exists (
    select 1
      from public.invoice_lines l
      join public.invoices i on i.id = l.invoice_id
     where l.owner_id = new.owner_id
       and i.owner_id = new.owner_id
       and i.patient_id = line_patient
       and i.status <> 'cancelled'
       and l.billing_month = new.billing_month
       and l.id <> new.id
  ) then
    raise exception '%',
      'The monthly charge for '
        || to_char(to_date(new.billing_month || '-01', 'YYYY-MM-DD'), 'FMMonth YYYY')
        || ' is already on an invoice for this person, so it wasn''t added again.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger one_monthly_charge_per_month
  before insert or update of billing_month, invoice_id on public.invoice_lines
  for each row execute function public.one_monthly_charge_per_month();
