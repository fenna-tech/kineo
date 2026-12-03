-- Marks a monthly care-home invoice line with the month it bills ("2026-11"), keyed to
-- the invoice's patient, so the monthly run never bills a patient's month twice, even
-- if the line's name later changes (a new rate label, a discharge date). Null for every
-- other line. It is set only when the line is inserted on a draft invoice; the existing
-- invoice_lines_only_on_draft lock treats it like any other column, so a sent, paid or
-- cancelled invoice's lines can't change it.

alter table public.invoice_lines
  add column billing_month text,
  add constraint invoice_lines_billing_month_valid
    check (billing_month is null or billing_month ~ '^\d{4}-(0[1-9]|1[0-2])$');
