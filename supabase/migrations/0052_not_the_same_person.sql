-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: "Not the same person", for everyone (run after 0051)
--
-- Two clients marked as different people were only remembered in the browser that said so. This keeps each pair in the
-- database, so it holds on every device and for the whole team. The smaller id is always first, so a pair is one row.
--
-- Backup: a new table only; no existing rows change.
--
-- Rollback (Supabase SQL Editor):
--   drop table if exists not_duplicates;
--
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists not_duplicates (
  applicant_id  uuid not null references applicants(id) on delete cascade,
  other_id      uuid not null references applicants(id) on delete cascade,
  said_by       uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  primary key (applicant_id, other_id),
  check (applicant_id < other_id)
);
create index if not exists not_duplicates_other_idx on not_duplicates (other_id);
alter table not_duplicates enable row level security;
grant select, insert, delete on not_duplicates to authenticated;
do $$ begin
  create policy not_duplicates_team on not_duplicates for all to authenticated using (true) with check (true);
exception when duplicate_object then null; end $$;

drop trigger if exists keel_audit on not_duplicates;
create trigger keel_audit after insert or update or delete on not_duplicates for each row execute function keel_audit();

select keel_guard();
