-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: a fee or incentive can be Invoiced (run after 0041)
--
-- Refinement spec item 5. Money went straight from Due to Chased or Paid, so an invoice that had gone out looked the
-- same as one nobody had sent. Receivables gain the status between them:
--   due → invoiced → chased → paid      (raising an invoice in Keel now moves Due to Invoiced by itself, with the
--                                       invoice number and date)
-- Fees and incentives already carrying an invoice number while still Due (KL-INV-0102 to 0104, raised 9 Nov) are moved
-- to Invoiced once here, each with a line on the client's timeline. Nothing else changes.
--
-- Backup: receivables as it was is copied to keel_backup.receivables_before_0042 first.
--
-- Rollback (Supabase SQL Editor):
--   update receivables set status = 'due' where status = 'invoiced';
--   alter table receivables drop constraint if exists receivables_status_check;
--   alter table receivables add constraint receivables_status_check
--     check (status in ('due', 'chased', 'paid', 'to_claim', 'submitted', 'declined'));
--
-- Row level security stays as it is (signed-in only); nothing here is reachable without signing in.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create schema if not exists keel_backup;
revoke all on schema keel_backup from public;
do $$ begin
  revoke all on schema keel_backup from anon, authenticated;
exception when undefined_object then null; end $$;
create table if not exists keel_backup.receivables_before_0042 as table public.receivables;

alter table receivables drop constraint if exists receivables_status_check;
alter table receivables add constraint receivables_status_check
  check (status in ('due', 'invoiced', 'chased', 'paid', 'to_claim', 'submitted', 'declined'));

-- once: invoices already raised while still Due are Invoiced, each noted on the client's timeline
with moved as (
  update receivables set status = 'invoiced'
  where status = 'due' and invoice_number is not null
  returning applicant_id, invoice_number, invoiced_on, kind, payer
)
insert into activities (entity_type, entity_id, kind, body)
select 'applicant', applicant_id, 'money',
  'Invoice ' || invoice_number || ' to ' || payer || ' marked Invoiced'
    || coalesce(' (raised ' || to_char(invoiced_on, 'FMDD Mon YYYY') || ')', '') || ' (0042)'
from moved;
