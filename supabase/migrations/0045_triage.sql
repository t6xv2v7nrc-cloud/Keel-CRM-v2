-- ════════════════════════════════════════════════════════════════════
-- Keel CRM v2: triage kept for every client, and the machine's ticks (run after 0044)
--
-- Every 15 minutes netlify/functions/machine-tick.ts triages each client still being housed, by the same rules as the
-- app (src/lib/triage.ts): how hot they are (hot, warm, cool, parked), a score out of 100, where they are on the line
-- and the one thing to do next. Two new tables, nothing else changes:
--   client_triage   one row per client: the latest triage. When a client turns hot, or a new referral is triaged
--                   for the first time, a line goes on their timeline (activities, kind "triage").
--   machine_ticks   one row per tick: how many it checked, how many changed, how many are hot and late, in words.
-- The app works these out itself as well; the tables are what lets phones be told (push) and Home say when Keel
-- last ticked. Written by the server only (service role); signed-in people can read them. Kept to 60 days of ticks.
--
-- Backup: no existing table changes, so nothing to back up.
--
-- Rollback (Supabase SQL Editor):
--   drop table if exists machine_ticks;
--   drop table if exists client_triage;
--   delete from activities where kind = 'triage';
--
-- Row level security on for both; signed-in people may read, nobody may write through the API (the server's service
-- key is the only writer). Nothing is reachable without signing in.
-- Idempotent; safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists client_triage (
  applicant_id uuid primary key references applicants(id) on delete cascade,
  priority     text not null,
  score        smallint not null default 0,
  station      text,
  next_kind    text,
  next_words   text,
  next_due     timestamptz,
  late         boolean not null default false,
  verdict      text,
  triaged_at   timestamptz not null default now(),
  changed_at   timestamptz not null default now()
);

alter table client_triage drop constraint if exists client_triage_priority_check;
alter table client_triage add constraint client_triage_priority_check check (priority in ('hot', 'warm', 'cool', 'parked'));
create index if not exists client_triage_priority_idx on client_triage (priority, score desc);

create table if not exists machine_ticks (
  id       uuid primary key default gen_random_uuid(),
  ran_at   timestamptz not null default now(),
  checked  integer not null default 0,
  changed  integer not null default 0,
  hot      integer not null default 0,
  late     integer not null default 0,
  summary  text,
  details  jsonb
);
create index if not exists machine_ticks_ran_at_idx on machine_ticks (ran_at desc);

alter table client_triage enable row level security;
alter table machine_ticks enable row level security;

do $$ begin
  create policy read_client_triage on client_triage for select to authenticated using (true);
exception when duplicate_object then null; end $$;
do $$ begin
  create policy read_machine_ticks on machine_ticks for select to authenticated using (true);
exception when duplicate_object then null; end $$;

revoke all on client_triage, machine_ticks from anon;
revoke insert, update, delete on client_triage, machine_ticks from authenticated;
grant select on client_triage, machine_ticks to authenticated;
